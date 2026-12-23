#!/usr/bin/env python3
"""MAD Group backup. READ-ONLY towards the project it copies.

Usage: python3 backup.py dev|live|local [folder]      Guide: docs/engineering/backup.md

Saves the whole Supabase database and every Storage file on this computer, then proves the backup:
the database copy is restored into a throwaway local Postgres and compared with the original, and every
file is compared by path, size and checksum. The report says PASS only if every check passed.
A PASS still leaves one step: restore.py puts the backup into a new, empty project and compares again.

Needs Python 3.8+ and PostgreSQL 17. It asks for the database password and a Supabase secret key.
Both stay in memory: they are never written, shown or sent anywhere except to your own Supabase project.
"""
import base64, concurrent.futures, csv, datetime, getpass, hashlib, json, os, pathlib, re, secrets
import shutil, socket, ssl, subprocess, sys, tempfile, time, urllib.error, urllib.parse, urllib.request

REFS = {"live": "kgnqsonykmrisibnoifi", "dev": "ztmtxuiwmosyqtqzcfij"}
SCHEMAS = ["public", "auth", "storage", "supabase_migrations"]
EXE = ".exe" if os.name == "nt" else ""

KIND = sys.argv[1] if __name__ == "__main__" and len(sys.argv) > 1 else ""
if __name__ == "__main__" and KIND not in ("live", "dev", "local"):
    sys.exit("Say which project: backup.py dev, backup.py live or backup.py local (a Supabase stack on this computer).")
REF = REFS.get(KIND, "local")
# "local" reads its addresses from the environment, and only accepts this same computer.
LOCAL_DB, LOCAL_API = os.environ.get("MAD_LOCAL_DB", "127.0.0.1:54322"), os.environ.get("MAD_LOCAL_API", "http://127.0.0.1:54321")
if not (re.fullmatch(r"127\.0\.0\.1:\d+", LOCAL_DB) and re.fullmatch(r"http://127\.0\.0\.1:\d+", LOCAL_API)):
    sys.exit("local only works on this computer.")
API = LOCAL_API if KIND == "local" else f"https://{REF}.supabase.co"


class Stop(Exception):
    pass


def say(text):
    print(text, flush=True)


def find_tools():
    names = ["pg_dump", "pg_restore", "psql", "initdb", "pg_ctl", "postgres"]
    places = [os.environ.get("PG17_BIN"), str(pathlib.Path(shutil.which("pg_dump") or "").parent),
              r"C:\Program Files\PostgreSQL\17\bin", "/opt/homebrew/opt/postgresql@17/bin",
              "/usr/local/opt/postgresql@17/bin", "/Applications/Postgres.app/Contents/Versions/17/bin",
              "/Library/PostgreSQL/17/bin", "/usr/lib/postgresql/17/bin"]
    for place in filter(None, places):
        folder = pathlib.Path(place)
        if all((folder / (n + EXE)).exists() for n in names):
            out = subprocess.run([str(folder / ("pg_dump" + EXE)), "--version"], capture_output=True, text=True).stdout
            if re.search(r"\) 17\.", out):
                return {n: str(folder / (n + EXE)) for n in names}, out.strip()
    raise Stop("PostgreSQL 17 was not found. Install version 17 (not 16 or 18), then run this again.")


def ask_connection():
    if KIND == "local":
        host, port = LOCAL_DB.split(":")
        return {"PGHOST": host, "PGPORT": port, "PGUSER": "postgres", "PGDATABASE": "postgres", "PGSSLMODE": "disable"}
    say("\nPaste the SESSION POOLER connection string (Supabase > Connect > Session pooler).")
    say("Leave [YOUR-PASSWORD] in it exactly as it is. The password is asked for separately.")
    text = input("> ").strip().strip('"')
    m = re.fullmatch(r"postgres(?:ql)?://([^:@/]+)(?::(.*))?@([a-z0-9.-]+):(\d+)/(\w+)(?:\?.*)?", text)
    if not m:
        raise Stop("That is not a connection string. It starts with postgresql://")
    user, _, host, port, db = m.groups()
    if user != f"postgres.{REF}":
        raise Stop("That string is for another project than the one you named. Nothing was done.")
    if not host.endswith(".pooler.supabase.com") or port != "5432":
        raise Stop("Use the SESSION pooler: the address ends in pooler.supabase.com and the port is 5432.")
    return {"PGHOST": host, "PGPORT": port, "PGUSER": user, "PGDATABASE": db, "PGSSLMODE": "require"}


def check_key(key):
    if KIND == "local":
        return
    if key.startswith("sb_secret_"):
        return
    try:
        part = key.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
        if claims.get("role") == "service_role" and claims.get("ref") == REF:
            return
    except Exception:
        pass
    raise Stop("That is not a secret key of this project. It must start with sb_secret_")


def run(args, env=None, stdin=None, ok=True):
    p = subprocess.run(args, env={**os.environ, **(env or {})}, input=stdin, capture_output=True, text=True, encoding="utf-8")
    if ok and p.returncode:
        raise Stop(f"{pathlib.Path(args[0]).stem} failed: {p.stderr.strip()[-900:]}")
    return p


def query(tools, env, sql):
    """One read-only transaction; returns the rows as lists."""
    script = ("\\set ON_ERROR_STOP on\nBEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;\n"
              "SET LOCAL search_path = ''; SET LOCAL timezone = 'UTC'; SET LOCAL datestyle = 'ISO'; SET LOCAL extra_float_digits = 1;\n"
              + sql + "\nROLLBACK;\n")
    out = run([tools["psql"], "-X", "-q", "-A", "-t", "-w", "-f", "-"], {**env, "PGCLIENTENCODING": "UTF8"}, script).stdout
    return [json.loads(line) for line in out.splitlines() if line.strip()]


LIST = "(" + ",".join(f"'{s}'" for s in SCHEMAS) + ")"
# Every object definition, as kind / name / hash. The same query runs on the original and on the restored copy.
OBJECTS = f"""
WITH o(kind, name, def) AS (
  SELECT 'function', p.oid::regprocedure::text, md5(p.prosrc || p.prosecdef || p.provolatile::text || p.proretset || p.prorettype::regtype::text || p.proowner::regrole::text
      || coalesce(p.proconfig::text,'') || coalesce((SELECT string_agg(r || has_function_privilege(r, p.oid, 'execute'), ',') FROM unnest(array['anon','authenticated','service_role']) r), ''))
    FROM pg_catalog.pg_proc p WHERE p.pronamespace::regnamespace::text IN {LIST}
  UNION ALL SELECT 'policy', schemaname||'.'||tablename||'.'||policyname, md5(permissive||roles::text||cmd||coalesce(qual,'')||'|'||coalesce(with_check,''))
    FROM pg_catalog.pg_policies WHERE schemaname IN {LIST}
  UNION ALL SELECT 'trigger', t.tgrelid::regclass::text||'.'||t.tgname, md5(pg_catalog.pg_get_triggerdef(t.oid)||t.tgenabled::text)
    FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid WHERE NOT t.tgisinternal AND c.relnamespace::regnamespace::text IN {LIST}
  UNION ALL SELECT 'index', i.indexrelid::regclass::text, md5(pg_catalog.pg_get_indexdef(i.indexrelid))
    FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid=i.indrelid WHERE c.relnamespace::regnamespace::text IN {LIST}
  UNION ALL SELECT 'constraint', c.conrelid::regclass::text||'.'||c.conname, md5(pg_catalog.pg_get_constraintdef(c.oid)||c.convalidated)
    FROM pg_catalog.pg_constraint c WHERE c.conrelid<>0 AND c.contype<>'n' AND c.connamespace::regnamespace::text IN {LIST}
  UNION ALL SELECT 'view', c.oid::regclass::text, md5(pg_catalog.pg_get_viewdef(c.oid)||coalesce(c.reloptions::text,''))
    FROM pg_catalog.pg_class c WHERE c.relkind IN ('v','m') AND c.relnamespace::regnamespace::text IN {LIST}
  UNION ALL SELECT 'enum', t.oid::regtype::text, md5(string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder))
    FROM pg_catalog.pg_type t JOIN pg_catalog.pg_enum e ON e.enumtypid=t.oid WHERE t.typnamespace::regnamespace::text IN {LIST} GROUP BY t.oid
  UNION ALL SELECT 'table', c.oid::regclass::text, md5(c.relowner::regrole::text||c.relrowsecurity||c.relforcerowsecurity
      ||(SELECT string_agg(a.attname||' '||pg_catalog.format_type(a.atttypid,a.atttypmod)||a.attnotnull||a.attidentity::text||a.attgenerated::text||coalesce(pg_catalog.pg_get_expr(d.adbin,d.adrelid),''), ',' ORDER BY a.attname COLLATE "C")
          FROM pg_catalog.pg_attribute a LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)
      ||(SELECT string_agg(r||p||has_table_privilege(r,c.oid,p), ',') FROM unnest(array['anon','authenticated','service_role']) r, unnest(array['select','insert','update','delete']) p))
    FROM pg_catalog.pg_class c WHERE c.relkind IN ('r','p') AND c.relnamespace::regnamespace::text IN {LIST}
  UNION ALL SELECT 'sequence', c.oid::regclass::text, md5(coalesce(pg_catalog.pg_sequence_last_value(c.oid)::text,'unused'))
    FROM pg_catalog.pg_class c WHERE c.relkind='S' AND c.relnamespace::regnamespace::text IN {LIST}
) SELECT json_build_array(kind, name, def) FROM o ORDER BY kind, name COLLATE "C";"""


def inventory(tools, env):
    """Object definitions, plus the row count and content hash of every table."""
    objects = {(k, n): d for k, n, d in query(tools, env, OBJECTS)}
    tables = [r[0] for r in query(tools, env, f"SELECT json_build_array(format('%I.%I', schemaname, tablename)) FROM pg_catalog.pg_tables WHERE schemaname IN {LIST} ORDER BY 1::text;")]
    sql = "\n".join(f"SELECT json_build_array('{t}', count(*), md5(coalesce(string_agg(md5(t::text), '' ORDER BY md5(t::text)), ''))) FROM {t} t;" for t in tables)
    return objects, {t: (n, h) for t, n, h in query(tools, env, sql)}


# How many rows of each table every user may see. Restored rules must give the same numbers.
SEEN = """DO $f$
DECLARE u record; t record; n bigint;
BEGIN
  FOR u IN SELECT id::text id FROM auth.users UNION ALL SELECT 'nobody' ORDER BY 1 LOOP
    PERFORM set_config('request.jwt.claims', CASE WHEN u.id = 'nobody' THEN '{"role":"anon"}' ELSE json_build_object('sub', u.id, 'role', 'authenticated')::text END, true);
    FOR t IN SELECT format('%I.%I', schemaname, tablename) name FROM pg_catalog.pg_tables WHERE schemaname = 'public' OR (schemaname = 'storage' AND tablename = 'objects') ORDER BY 1 LOOP
      BEGIN
        EXECUTE CASE WHEN u.id = 'nobody' THEN 'SET LOCAL ROLE anon' ELSE 'SET LOCAL ROLE authenticated' END;
        EXECUTE 'SELECT count(*) FROM ' || t.name INTO n;
      EXCEPTION WHEN insufficient_privilege THEN n := -1; END;
      RESET ROLE;
      IF n <> 0 THEN RAISE INFO '%', json_build_array(u.id, t.name, n); END IF;
    END LOOP;
  END LOOP;
END $f$;"""


def visible(tools, env):
    """Per user and table: the number of rows the access rules show (-1: refused). Read-only."""
    script = "\\set ON_ERROR_STOP on\nBEGIN READ ONLY;\n" + SEEN + "\nROLLBACK;\n"
    out = run([tools["psql"], "-X", "-q", "-w", "-f", "-"], {**env, "PGCLIENTENCODING": "UTF8"}, script).stderr
    rows = [json.loads(line[line.index("["):]) for line in out.splitlines() if "INFO:" in line]
    if not rows:
        raise Stop("The access rules could not be read: " + out[-300:])
    return {f"{u} {t}": n for u, t, n in rows}


def http(path, key, body=None):
    headers = {"apikey": key, "Content-Type": "application/json", "User-Agent": "backup"}
    if key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + key
    req = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), headers=headers)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code < 500 and e.code != 429:
                raise Stop(f"Storage refused a request (HTTP {e.code}). Check that the secret key belongs to this project.")
        except urllib.error.URLError as e:
            if isinstance(e.reason, ssl.SSLCertVerificationError):
                raise Stop("Python cannot check security certificates. On a Mac, run 'Install Certificates.command' in the Python folder.")
        except OSError:
            pass
        time.sleep(2 ** attempt)
    raise Stop("Storage did not answer after 4 tries. Check the internet connection.")


def list_bucket(bucket, key, prefix=""):
    found, offset = [], 0
    while True:
        page = json.loads(http("/storage/v1/object/list/" + urllib.parse.quote(bucket), key,
                               {"prefix": prefix, "limit": 100, "offset": offset, "sortBy": {"column": "name", "order": "asc"}}))
        for item in page:
            name = f"{prefix}/{item['name']}" if prefix else item["name"]
            found += [name] if item.get("id") else list_bucket(bucket, key, name)
        if len(page) < 100:
            return found
        offset += 100


def download(bucket, name, key, root):
    parts = [bucket] + name.split("/")
    if any(p in ("", ".", "..") or re.search(r'[<>:"\\|?*\x00-\x1f]', p) for p in parts):
        raise Stop(f"A file name cannot be saved safely on this computer: {bucket}/{name}")
    data = http("/storage/v1/object/authenticated/" + "/".join(urllib.parse.quote(p, safe="") for p in parts), key)
    target = root.joinpath(*parts)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)


def restore(tools, dump, roles, work):
    """Restores the dump into a new local Postgres that only this script can use. Returns (env, stop, errors)."""
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]
    pw, data = secrets.token_hex(16), work / "pg"
    (work / "pw").write_text(pw)
    run([tools["initdb"], "-D", str(data), "-U", "postgres", "-A", "scram-sha-256", "--pwfile", str(work / "pw"), "--locale=C", "-E", "UTF8"])
    with open(data / "postgresql.conf", "a") as f:
        f.write(f"\nport = {port}\nlisten_addresses = '127.0.0.1'\nunix_socket_directories = ''\nfsync = off\n")
    # No pipes here: on Windows the server would keep them open and block this script.
    if subprocess.run([tools["pg_ctl"], "-D", str(data), "-l", str(work / "log"), "-w", "start"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        raise Stop("The local test database did not start.")
    stop = lambda: subprocess.run([tools["pg_ctl"], "-D", str(data), "-m", "immediate", "-w", "stop"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        env = {"PGHOST": "127.0.0.1", "PGPORT": str(port), "PGUSER": "postgres", "PGPASSWORD": pw, "PGDATABASE": "postgres", "PGSSLMODE": "disable"}
        setup = "".join(f'CREATE ROLE "{r}" NOLOGIN;\n' for r in roles if r != "postgres" and re.fullmatch(r"\w+", r))
        setup += "CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA supabase_migrations; CREATE SCHEMA extensions;\n"
        setup += 'CREATE EXTENSION "uuid-ossp" SCHEMA extensions; CREATE EXTENSION pgcrypto SCHEMA extensions;\n'
        run([tools["psql"], "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", "-"], env, setup)
        p = run([tools["pg_restore"], "-d", "postgres"] + [x for s in SCHEMAS for x in ("-n", s)] + [str(dump)], env, ok=False)
        return env, stop, re.findall(r"error: (.*)", p.stderr)
    except BaseException:
        stop(); raise


def digest(path, kind):
    return hashlib.new(kind, path.read_bytes()).hexdigest()


def backup(out, tools, version, env, key):
    checks, notes = [], []
    def check(name, passed, detail=""):
        checks.append((name, bool(passed), detail)); say(f"  {'PASS' if passed else 'FAIL'}  {name}" + (f": {detail}" if detail else ""))

    say("\n1/5 Reading the inventory")
    before = inventory(tools, env)
    roles = [r[0] for r in query(tools, env, "SELECT json_build_array(rolname) FROM pg_catalog.pg_roles WHERE rolname !~ '^pg_' ORDER BY 1::text;")]
    config = query(tools, env, """SELECT json_build_object('server', version(),
      'extensions', (SELECT json_object_agg(extname, extversion) FROM pg_catalog.pg_extension),
      'role_settings', (SELECT json_agg(json_build_array(coalesce(r.rolname,'(all)'), s.setconfig)) FROM pg_catalog.pg_db_role_setting s LEFT JOIN pg_catalog.pg_roles r ON r.oid=s.setrole),
      'realtime_tables', (SELECT json_agg(schemaname||'.'||tablename) FROM pg_catalog.pg_publication_tables WHERE pubname='supabase_realtime'),
      'roles', (SELECT json_agg(rolname) FROM pg_catalog.pg_roles WHERE rolname !~ '^pg_'));""")[0]

    if "pg_cron" in config["extensions"]:
        config["scheduled"] = query(tools, env, "SELECT json_build_array(jobname, schedule, command) FROM cron.job ORDER BY 1::text;")
    seen = visible(tools, env)

    say("2/5 Exporting the database")
    db = out / "database"; db.mkdir()
    dump = db / "full.dump"
    run([tools["pg_dump"], "-Fc", "-w", "-f", str(dump)], env)
    after = inventory(tools, env)
    run([tools["pg_restore"], "-f", str(db / "full-readable.sql"), str(dump)])
    try:
        config["auth_public_settings"] = json.loads(http("/auth/v1/settings", key))
    except Stop:
        notes.append("The public sign-in settings could not be read.")
    (db / "configuration.json").write_text(json.dumps(config, indent=2, ensure_ascii=False), encoding="utf-8")

    say("3/5 Restoring the export into a temporary local database and comparing")
    (out / "inventory.json").write_text(json.dumps({"objects": [[*k, v] for k, v in after[0].items()], "tables": after[1], "seen": seen}, indent=1), encoding="utf-8")
    contents = run([tools["pg_restore"], "-l", str(dump)]).stdout
    check("Database archive is readable", "TABLE DATA public" in contents, f"{sum(1 for l in contents.splitlines() if l and l[0].isdigit())} entries, {dump.stat().st_size:,} bytes")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) if sys.version_info >= (3, 10) else tempfile.TemporaryDirectory() as tmp:
        renv, stop, errors = restore(tools, dump, roles, pathlib.Path(tmp))
        try:
            restored = inventory(tools, renv)
            stored = query(tools, renv, "SELECT json_build_array(bucket_id, name, (metadata->>'size')::bigint, trim(both '\"' from metadata->>'eTag')) FROM storage.objects ORDER BY 1::text COLLATE \"C\";")
            buckets = [r[0] for r in query(tools, renv, "SELECT json_build_array(id) FROM storage.buckets ORDER BY 1::text;")]
        finally:
            stop()
    kinds = sorted({k for k, _ in before[0]})
    for kind in kinds:
        live = {k: v for k, v in before[0].items() if k[0] == kind}; copy = {k: v for k, v in restored[0].items() if k[0] == kind}
        late = {k: v for k, v in after[0].items() if k[0] == kind}
        bad = [n for n in sorted(set(live) | set(copy)) if copy.get(n) not in (live.get(n), late.get(n))]
        check(f"Definitions match: {kind}", not bad, f"{len(copy)} of {len(live)}" + (f"; different: {', '.join(n[1] for n in bad[:8])}" if bad else ""))
    bad = [t for t in before[1] if restored[1].get(t) not in (before[1][t], after[1].get(t))]
    rows = sum(n for n, _ in restored[1].values())
    check("Every table has the same rows and content", not bad and set(before[1]) == set(restored[1]),
          f"{len(restored[1])} of {len(before[1])} tables, {rows:,} rows" + (f"; different: {', '.join(bad[:8])}" if bad else ""))
    changed = [t for t in before[1] if before[1][t] != after[1].get(t)]
    if changed:
        notes.append("Tables that changed while the backup ran: " + ", ".join(changed))
    if errors:
        notes.append(f"{len(errors)} messages while restoring locally (the comparison above decides the result). First: " + "; ".join(errors[:5]))

    say("4/5 Downloading the Storage files")
    root = out / "storage"; root.mkdir()
    listed = [(b, n) for b in buckets for n in list_bucket(b, key)]
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        for i, _ in enumerate(pool.map(lambda x: download(x[0], x[1], key, root), listed), 1):
            if i % 50 == 0: say(f"  {i} of {len(listed)}")

    say("5/5 Checking the Storage files")
    local = {p.relative_to(root).as_posix(): p for p in root.rglob("*") if p.is_file()}
    expected = {f"{b}/{n}": (size, tag) for b, n, size, tag in stored}
    missing, extra = sorted(set(expected) - set(local)), sorted(set(local) - set(expected))
    check("File count", len(local) == len(expected), f"{len(local)} downloaded, {len(expected)} recorded in the database")
    check("Paths match, and the Storage listing agrees", not missing and not extra and {f"{b}/{n}" for b, n in listed} == set(expected), f"missing {len(missing)}, extra {len(extra)}")
    both = sorted(set(expected) & set(local))
    wrong = [n for n in both if local[n].stat().st_size != expected[n][0]]
    check("Sizes match", not wrong and not missing, f"{sum(p.stat().st_size for p in local.values()):,} bytes" + (f"; wrong: {', '.join(wrong[:5])}" if wrong else ""))
    simple = [n for n in both if re.fullmatch(r"[0-9a-f]{32}", expected[n][1] or "")]
    wrong = [n for n in simple if digest(local[n], "md5") != expected[n][1]]
    check("Checksums match the ones Supabase recorded", not wrong and len(simple) == len(expected), f"{len(simple) - len(wrong)} of {len(expected)}")
    with open(out / "storage-manifest.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["path", "bytes", "md5", "sha256"])
        for n in sorted(local): w.writerow([n, local[n].stat().st_size, digest(local[n], "md5"), digest(local[n], "sha256")])
    lines = [f"{b}/{n} {size} {tag}" for b, n, size, tag in sorted(stored, key=lambda r: (r[0].encode(), r[1].encode()))]
    return checks, notes, missing, restored, hashlib.md5("\n".join(lines).encode()).hexdigest(), len(listed)


def report(out, started, version, result, failure):
    ok = not failure and all(c[1] for c in result[0])
    lines = [f"# MAD Group backup report: {KIND} ({REF})", "", f"**Result: {'PASS' if ok else 'FAIL: do not rely on this backup'}**", "",
             f"- Started: {started:%Y-%m-%d %H:%M:%S} UTC", f"- Finished: {datetime.datetime.now(datetime.timezone.utc):%Y-%m-%d %H:%M:%S} UTC",
             f"- Database backup: `{out / 'database' / 'full.dump'}`", f"- Storage backup: `{out / 'storage'}`", f"- Tool: {version}", ""]
    if failure: lines += ["## Error", "", failure, ""]
    if result:
        checks, notes, missing, restored, manifest, _ = result
        lines += ["## Checks", "", "| Check | Result | Detail |", "| --- | --- | --- |"] + [f"| {n} | {'PASS' if p else 'FAIL'} | {d} |" for n, p, d in checks]
        lines += ["", f"Storage manifest hash: `{manifest}`", "", "## Missing files", "", *([f"- {m}" for m in missing] or ["None."])]
        lines += ["", "## Notes", "", *([f"- {n}" for n in notes] or ["None."])]
        lines += ["", "## Rows per table", "", *[f"- {t}: {n}" for t, (n, _) in sorted(restored[1].items()) if n]]
    lines += ["", "## Not included", "",
              "- Passwords and keys: the database password, API keys, JWT secret and Cloudflare Worker secrets.",
              "- Dashboard settings: sign-in providers, email templates, URL settings, network rules. Only the public sign-in settings are saved.",
              "- Cloudflare and domain settings. The application code is in GitHub.",
              "- Here the restore was tested in a plain local Postgres. restore.py tests it in a real, separate Supabase project.", ""]
    (out / "BACKUP-REPORT.md").write_text("\n".join(lines), encoding="utf-8")
    sums = [f"{digest(p, 'sha256')}  {p.relative_to(out).as_posix()}" for p in sorted(out.rglob("*")) if p.is_file()]
    (out / "SHA256SUMS.txt").write_text("\n".join(sums) + "\n", encoding="utf-8")
    return ok


def main():
    base = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else pathlib.Path.home() / "MAD-Group-Backups").expanduser().resolve()
    if any((p / ".git").exists() for p in [base, *base.parents]):
        raise Stop("That folder is inside a Git repository. Choose another one, so the backup can never be committed.")
    tools, version = find_tools()
    say(f"MAD Group backup of {KIND} (read-only). Using {version}\nBackups are saved in {base}")
    env = ask_connection()
    env["PGPASSWORD"] = os.environ.get("MAD_LOCAL_PASSWORD", "postgres") if KIND == "local" else getpass.getpass("Database password (nothing shows while you type): ")
    key = os.environ["MAD_LOCAL_KEY"] if KIND == "local" else getpass.getpass("Secret key, starting with sb_secret_ (nothing shows): ").strip()
    check_key(key)
    env["PGCONNECT_TIMEOUT"] = "20"
    query(tools, env, "SELECT json_build_array(1);")  # stops here if the password is wrong
    started = datetime.datetime.now(datetime.timezone.utc)
    out = base / f"mad-group-erp-{KIND}_{started:%Y-%m-%d_%H%M%S}Z"
    out.mkdir(parents=True)
    if os.name != "nt": os.chmod(out, 0o700)
    result = failure = None
    try:
        result = backup(out, tools, version, env, key)
    except Stop as e:
        failure = str(e)
    except Exception as e:
        failure = f"Unexpected error: {type(e).__name__}: {e}"
    if failure:
        for secret in (env["PGPASSWORD"], key):
            if secret: failure = failure.replace(secret, "[hidden]")
        say("\nERROR: " + failure)
    ok = report(out, started, version, result, failure)
    say(f"\n{'PASS: the backup is complete and verified.' if ok else 'FAIL: do not rely on this backup.'}\nReport: {out / 'BACKUP-REPORT.md'}")
    return 0 if ok else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Stop as e:
        sys.exit(f"\nStopped: {e}")
    except KeyboardInterrupt:
        sys.exit("\nCancelled.")
