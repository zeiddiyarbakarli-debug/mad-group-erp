#!/usr/bin/env python3
"""Puts a MAD Group backup into a NEW, EMPTY Supabase project and proves that it arrived.

Usage: python3 restore.py <backup folder>      Guide: docs/engineering/backup.md

It refuses the live and the development project and every database that already has tables. It compares every definition,
every row, every file and what each user may see with the inventory taken when the backup was made.
"""
import concurrent.futures, csv, getpass, hashlib, json, os, pathlib, re, sys, urllib.error, urllib.parse, urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from backup import OBJECTS, REFS, Stop, digest, find_tools, inventory, query, run, say, visible

# Kept by Supabase itself in every project, or valid for one project only.
OWN = {"auth.schema_migrations", "storage.migrations"}
PER_PROJECT = {"public.kn_worker", "public.kn_tickets", "public.me_worker", "public.me_tickets"}
FILES = """SELECT json_build_array(bucket_id, name, metadata->>'size', trim(both '"' from metadata->>'eTag'), metadata->>'mimetype', owner_id, created_at, user_metadata)
  FROM storage.objects ORDER BY bucket_id COLLATE "C", name COLLATE "C";"""


def target():
    db, api = os.environ.get("MAD_RESTORE_DB", ""), os.environ.get("MAD_RESTORE_API", "")
    local = re.fullmatch(r"127\.0\.0\.1:\d+", db) and re.fullmatch(r"http://127\.0\.0\.1:\d+", api)
    if local:
        host, port = db.split(":")
        env = {"PGHOST": host, "PGPORT": port, "PGUSER": "postgres", "PGDATABASE": "postgres", "PGSSLMODE": "disable",
               "PGPASSWORD": os.environ.get("MAD_RESTORE_PASSWORD", "postgres")}
        return env, api, os.environ["MAD_RESTORE_KEY"]
    say("\nPaste the SESSION POOLER connection string of the NEW, EMPTY project. Leave [YOUR-PASSWORD] in it as it is.")
    m = re.fullmatch(r"postgres(?:ql)?://postgres\.([a-z]{20})(?::.*)?@([a-z0-9.-]+\.pooler\.supabase\.com):5432/postgres(?:\?.*)?", input("> ").strip())
    if not m:
        raise Stop("That is not a session pooler connection string of a Supabase project.")
    if m[1] in REFS.values():
        raise Stop("That is the live or the development project. A backup is only restored into a new one.")
    env = {"PGHOST": m[2], "PGPORT": "5432", "PGUSER": "postgres." + m[1], "PGDATABASE": "postgres", "PGSSLMODE": "require",
           "PGPASSWORD": getpass.getpass("Its database password (nothing shows): ")}
    return env, f"https://{m[1]}.supabase.co", getpass.getpass("Its secret key, starting with sb_secret_ (nothing shows): ").strip()


def sql(tools, env, text):
    return run([tools["psql"], "-X", "-q", "-w", "-v", "ON_ERROR_STOP=1", "-f", "-"], {**env, "PGCLIENTENCODING": "UTF8"}, text).stdout


def load(tools, env, text):
    """In one transaction, without firing triggers: the rows already contain what the triggers once did."""
    sql(tools, env, "BEGIN;\nSET session_replication_role = replica;\n" + text + "\nCOMMIT;\n")


def wanted(line, present, filled):
    """Which entries of the archive a project that already has Supabase's own tables still needs."""
    m = re.match(r"\d+; \d+ \d+ (.+)$", line)
    if not m:
        return False
    kinds = ("TABLE DATA", "SEQUENCE SET", "DEFAULT ACL", "TRIGGER", "POLICY", "SCHEMA", "ACL", "COMMENT")
    kind = next((k for k in kinds if m[1].startswith(k + " ")), "")
    schema, _, rest = m[1][len(kind) + 1:].partition(" ") if kind else m[1].split(" TABLE ")[-1].partition(" ")
    if schema in ("auth", "storage"):
        name = rest.rsplit(" ", 1)[0]
        if kind == "TABLE DATA":
            # Some of Supabase's own tables refuse even an empty load.
            return f"{schema}.{name}" in filled - OWN
        if kind in ("TRIGGER", "POLICY"):
            return (kind.lower(), f"{schema}.{name.replace(' ', '.', 1)}") not in present
        return kind == "SEQUENCE SET"
    if kind == "DEFAULT ACL":
        return schema == "public" and line.rstrip().endswith(" postgres")
    if kind in ("SCHEMA", "COMMENT") and schema == "-":
        return False
    return bool(re.search(r" public ", line + " "))


def upload(api, key, root, bucket, name, mime):
    data = (root / bucket / name).read_bytes()
    where = f"{api}/storage/v1/object/" + "/".join(urllib.parse.quote(p, safe="") for p in [bucket, *name.split("/")])
    headers = {"apikey": key, "Content-Type": mime or "application/octet-stream", "x-upsert": "true", "User-Agent": "restore"}
    if key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + key
    try:
        urllib.request.urlopen(urllib.request.Request(where, data=data, headers=headers, method="POST"), timeout=120).read()
        del headers["x-upsert"], headers["Content-Type"]
        back = urllib.request.urlopen(urllib.request.Request(where.replace("/object/", "/object/authenticated/"), headers=headers), timeout=120).read()
    except urllib.error.HTTPError as e:
        raise Stop(f"Storage refused {bucket}/{name}: HTTP {e.code} {e.read()[:200]!r}")
    return hashlib.sha256(back).hexdigest()


def put_files(tools, env, api, key, root):
    """Sends the files. Storage gives each a new internal version; owner and dates are put back afterwards."""
    listed = query(tools, env, FILES)
    sql(tools, env, "CREATE TABLE public.restore_objects AS SELECT * FROM storage.objects; REVOKE ALL ON public.restore_objects FROM PUBLIC, anon, authenticated;")
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        sums = dict(zip([f"{f[0]}/{f[1]}" for f in listed], pool.map(lambda f: upload(api, key, root, f[0], f[1], f[4]), listed)))
    load(tools, env, """UPDATE storage.objects o SET owner = r.owner, owner_id = r.owner_id, created_at = r.created_at, updated_at = r.updated_at,
      last_accessed_at = r.last_accessed_at, user_metadata = r.user_metadata FROM public.restore_objects r WHERE r.id = o.id;
      DROP TABLE public.restore_objects;""")
    return sums


def compare(tools, env, saved, files_before, sums, manifest):
    checks = []
    def check(name, passed, detail=""):
        checks.append(bool(passed)); say(f"  {'PASS' if passed else 'FAIL'}  {name}" + (f": {detail}" if detail else ""))
    objects, tables = inventory(tools, env)
    ours = {(k, n): d for k, n, d in saved["objects"] if k == "sequence" or n.startswith("public.") or "." not in n.split("(")[0] or k in ("trigger", "policy")}
    bad = [f"{k} {n}" for (k, n), d in ours.items() if objects.get((k, n)) != d]
    check("Definitions: tables, functions, rules, triggers, indexes", not bad, f"{len(ours) - len(bad)} of {len(ours)}" + (f"; different: {', '.join(bad[:8])}" if bad else ""))
    skip = OWN | PER_PROJECT | {"storage.objects"}
    old = {t: tuple(v) for t, v in saved["tables"].items() if t not in skip}
    bad = [t for t, v in old.items() if tables.get(t) != v]
    check("Rows and their content", not bad, f"{len(old) - len(bad)} of {len(old)} tables, {sum(v[0] for v in old.values()):,} rows" + (f"; different: {', '.join(bad[:8])}" if bad else ""))
    after = query(tools, env, FILES)
    check("File records: name, size, checksum, type, owner, date", after == files_before, f"{len(after)} of {len(files_before)}")
    good = sum(sums.get(p) == s for p, s in manifest.items())
    check("File contents, downloaded again", good == len(manifest) == len(sums), f"{good} of {len(manifest)}")
    broken = query(tools, env, """SELECT json_build_array(c.conrelid::regclass::text, c.conname) FROM pg_catalog.pg_constraint c
      WHERE c.contype = 'f' AND NOT c.convalidated;""") + orphans(tools, env)
    check("Relations: every reference has its record", not broken, f"{len(broken)} broken" + (f": {broken[:5]}" if broken else ""))
    seen = visible(tools, env)
    drop = lambda d: {k: v for k, v in d.items() if k.split(" ", 1)[1] not in PER_PROJECT}
    was, now = drop(saved["seen"]), drop(seen)
    bad = [k for k in was.keys() | now.keys() if was.get(k) != now.get(k)]
    check("Permissions: what each user may see", not bad, f"{len(was)} counts" + (f"; different: {bad[:6]}" if bad else ""))
    return all(checks)


def orphans(tools, env):
    """Loading without triggers also skips the reference checks, so they are made here."""
    keys = query(tools, env, """SELECT json_build_array(c.conrelid::regclass::text, c.confrelid::regclass::text, c.conname,
        (SELECT json_agg(quote_ident(a.attname) ORDER BY k.n) FROM unnest(c.conkey) WITH ORDINALITY k(a, n) JOIN pg_catalog.pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.a),
        (SELECT json_agg(quote_ident(a.attname) ORDER BY k.n) FROM unnest(c.confkey) WITH ORDINALITY k(a, n) JOIN pg_catalog.pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.a))
      FROM pg_catalog.pg_constraint c WHERE c.contype = 'f' AND c.connamespace::regnamespace::text IN ('public', 'auth', 'storage');""")
    q = [f"SELECT json_build_array('{t}', '{name}', count(*)) FROM {t} x WHERE {' AND '.join(f'x.{c} IS NOT NULL' for c in own)} AND NOT EXISTS "
         f"(SELECT 1 FROM {to} y WHERE {' AND '.join(f'y.{b} = x.{a}' for a, b in zip(own, far))}) HAVING count(*) > 0;" for t, to, name, own, far in keys]
    return query(tools, env, "\n".join(q)) if q else []


def main():
    folder = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "").expanduser().resolve()
    dump = folder / "database" / "full.dump"
    if not dump.exists():
        raise Stop("Name the backup folder: the one that contains BACKUP-REPORT.md.")
    say("1/5 Checking the backup itself")
    for line in (folder / "SHA256SUMS.txt").read_text(encoding="utf-8").splitlines():
        total, name = line.split("  ", 1)
        if not (folder / name).exists() or digest(folder / name, "sha256") != total:
            raise Stop(f"The backup is damaged: {name}")
    saved = json.loads((folder / "inventory.json").read_text(encoding="utf-8"))
    config = json.loads((folder / "database" / "configuration.json").read_text(encoding="utf-8"))
    manifest = {r["path"]: r["sha256"] for r in csv.DictReader(open(folder / "storage-manifest.csv", encoding="utf-8"))}
    tools, _ = find_tools()
    env, api, key = target()
    if query(tools, env, "SELECT json_build_array(count(*)) FROM pg_catalog.pg_tables WHERE schemaname = 'public';") != [[0]]:
        raise Stop("The target already has tables. Nothing was changed. Use a new, empty project.")
    if query(tools, env, "SELECT json_build_array((SELECT count(*) FROM auth.users) + (SELECT count(*) FROM storage.objects));") != [[0]]:
        raise Stop("The target already has users or files. Nothing was changed. Use a new, empty project.")

    say("2/5 Loading the database")
    for name, where in (("pg_net", " WITH SCHEMA extensions"), ("pg_cron", "")):
        if name in config["extensions"]:
            sql(tools, env, f"SET client_min_messages = error; CREATE EXTENSION IF NOT EXISTS {name}{where};")
    present = {(k, n) for k, n, _ in query(tools, env, OBJECTS) if k in ("trigger", "policy")}
    filled = {t for t, v in saved["tables"].items() if v[0]}
    entries = run([tools["pg_restore"], "-l", str(dump)]).stdout.splitlines()
    keep = folder.parent / f".restore-{os.getpid()}.list"
    part = lambda lines: (keep.write_text("\n".join(lines) + "\n", encoding="utf-8"), run([tools["pg_restore"], "-L", str(keep), "-f", "-", str(dump)]).stdout)[1]
    try:
        # A new project may open every new table to visitors; the grants in the backup then decide alone.
        load(tools, env, "ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, service_role;\nALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;\nALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;\n"
             + part([l for l in entries if wanted(l, present, filled)]))
        files_before = query(tools, env, FILES)
        say(f"3/5 Sending {len(files_before)} files")
        # The reading of files must not start in the copy, and never call the project it came from.
        stop = {"public.kn_worker": "DELETE FROM public.kn_worker;\n", "public.me_worker": "UPDATE public.me_worker SET url = NULL, state = '{}', seen_at = NULL;\n"}
        sql(tools, env, "".join(q for t, q in stop.items() if t in saved["tables"]))
        sums = put_files(tools, env, api, key, folder / "storage")
        # Sending a file queues it for reading again. The saved text and people's decisions replace that.
        kn = [t for t in saved["tables"] if t.startswith("public.kn_")]
        if kn:
            load(tools, env, f"TRUNCATE {', '.join(kn)};\n" + part([l for l in entries if re.search(r" TABLE DATA public kn_(?!worker|tickets)", l)]))
    finally:
        keep.unlink(missing_ok=True)
    say("4/5 Comparing with the inventory of the backup")
    ok = compare(tools, env, saved, files_before, sums, manifest)
    say("5/5 " + ("PASS: the restored project is complete." if ok else "FAIL: do not use the restored project."))
    say("Still to do by hand: Edge Functions and their secrets, scheduled jobs (configuration.json), sign-in settings, the app's address and keys.")
    return 0 if ok else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Stop as e:
        sys.exit(f"\nStopped: {e}")
