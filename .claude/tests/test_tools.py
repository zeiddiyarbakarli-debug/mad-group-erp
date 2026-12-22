#!/usr/bin/env python3
"""Tests for the skill scripts and the shell guard. CAD/PDF tests are skipped when their libraries are not installed."""
import importlib.util, json, pathlib, re, subprocess, sys, tempfile, unittest

C = pathlib.Path(__file__).resolve().parents[1]
sys.dont_write_bytecode = True


def load(rel):
    spec = importlib.util.spec_from_file_location(pathlib.Path(rel).stem.replace("-", "_"), C / rel)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def has(name):
    return importlib.util.find_spec(name) is not None


class Quantities(unittest.TestCase):
    q = load("skills/quantity-calculation/scripts/quantities.py")

    def test_shared_cases(self):  # the same file is checked against roomMetrics() in src/test/studio-math.test.ts
        for c in json.loads((C / "skills/quantity-calculation/cases.json").read_text()):
            got = self.q.metrics(c["in"])
            self.assertEqual({k: got[k] for k in c["out"]}, c["out"], c)

    def test_reports_gaps(self):
        m = self.q.metrics({"length_m": 4, "width_m": 3})
        self.assertEqual(m["missing"], ["height_m"])
        self.assertIn("measurements are unverified", m["warnings"])
        with self.assertRaises(ValueError):
            self.q.metrics({"length_m": -4, "width_m": 3})


class Boq(unittest.TestCase):
    b = load("skills/boq-generation/scripts/validate_boq.py")
    item = dict(item_code="A1", description="x", unit="m2", quantity=10, waste_pct=10, material_cost=2, selling_unit_price=5,
                currency="USD", quantity_source="survey", price_basis="list 2026-12-01", spec_status="approved")

    def test_ok_and_tiers(self):
        e, w, t = self.b.validate([self.item, {**self.item, "item_code": "A2", "tier": "premium"}], "USD")
        self.assertEqual((e, w), ([], []))
        self.assertEqual((float(t["common"]["price"]), float(t["premium"]["price"]), float(t["common"]["cost"])), (55, 110, 22))

    def test_errors(self):
        bad = [{**self.item, "currency": "SYP"}, self.item, {**self.item, "item_code": "A3", "unit": "sqm", "quantity": "x", "waste_pct": 120}]
        text = "\n".join(self.b.validate(bad, "USD")[0])
        for s in ("never mix", "used twice", "unit 'sqm'", "not a number", "above 100"):
            self.assertIn(s, text)

    def test_open_points(self):
        w = self.b.validate([{**self.item, "quantity_source": "", "price_basis": "", "spec_status": "proposed"}], "USD")[1]
        self.assertEqual(len(w), 3)


class Compare(unittest.TestCase):
    c = load("skills/product-comparison/scripts/compare_products.py")

    def test_price_rules(self):
        a = dict(name_en="A", purchase_price=10, currency="USD", price_source="list", price_date="2026-12-01")
        out = self.c.table([a, {**a, "name_en": "B", "price_date": None}, {**a, "name_en": "C", "currency": "SYP"}], [], "2026-12-22")
        self.assertIn("unusable", out)
        self.assertIn("not ranked", out)
        self.assertIn("EXPIRED", self.c.table([{**a, "price_valid_until": "2026-12-02"}], [], "2026-12-22"))


class Handoff(unittest.TestCase):
    h = load("skills/quality-assurance/scripts/check_handoff.py")
    ok = {"task": "t", "from": "mep-engineer", "to": "chief-engineer", "artifacts": [], "open_questions": [],
          "findings": [{"claim": "c", "status": "verified", "source": "E-01 rev B"}]}

    def test_contract(self):
        self.assertEqual(self.h.check(self.ok), [])
        self.assertTrue(self.h.check({**self.ok, "from": "wizard"}))
        self.assertTrue(self.h.check({**self.ok, "findings": [{"claim": "c", "status": "verified"}]}))
        self.assertTrue(self.h.check({**self.ok, "findings": [{"claim": "c", "status": "needs_confirmation"}]}))
        self.assertTrue(self.h.check({**self.ok, "findings": [{"claim": "c", "status": "verified", "source": "s", "price": 5}]}))

    def test_documented_example_is_valid(self):
        doc = (C.parent / "docs/architecture/agents.md").read_text(encoding="utf-8")
        self.assertEqual(self.h.check(json.loads(re.search(r"```json\n(.*?)```", doc, re.S).group(1))), [])


class Guard(unittest.TestCase):
    g = load("hooks/guard-bash.py")

    def test_asks(self):
        for cmd, cur in (("git push origin main", "x"), ("git push", "main"), ("git push -u origin HEAD", "main"), ("git push origin x:main", "x"),
                         ("cd a && git -C b push origin main", "x"), ("git push --force origin x", "x"), ("git push origin +x", "x"),
                         ("npx wrangler deploy", "x"), ("npx drizzle-kit push", "x"), ("gh pr merge 3", "x"),
                         ("gh api -X PUT repos/o/r/pulls/3/merge", "x")):
            self.assertIsNotNone(self.g.reason(cmd, cur), cmd)

    def test_silent(self):
        for cmd in ("git push -u origin claude/main-menu", "git push", "git log main", "bun run build", "git commit -m 'push main'"):
            self.assertIsNone(self.g.reason(cmd, "claude/x"), cmd)

    def test_hook_protocol(self):
        run = lambda c: subprocess.run([sys.executable, str(C / "hooks/guard-bash.py")], input=json.dumps({"tool_input": {"command": c}}), capture_output=True, text=True)
        self.assertEqual(json.loads(run("git push origin main").stdout)["hookSpecificOutput"]["permissionDecision"], "ask")
        self.assertEqual(run("ls").stdout, "")


class Definitions(unittest.TestCase):
    """Every agent and skill has valid frontmatter, and everything it refers to exists."""

    def front(self, p):
        m = re.match(r"---\n(.*?)\n---\n", p.read_text(encoding="utf-8"), re.S)
        self.assertIsNotNone(m, p)
        return dict(line.split(": ", 1) for line in m.group(1).splitlines())

    def test_all(self):
        skills = {p.parent.name for p in C.glob("skills/*/SKILL.md")}
        agents = {p.stem for p in C.glob("agents/*.md")}
        self.assertEqual((len(skills), len(agents)), (11, 9))
        for p in C.glob("skills/*/SKILL.md"):
            f = self.front(p)
            self.assertEqual(f["name"], p.parent.name)
            self.assertTrue(f["description"].startswith("Use when"), p)
            for s in re.findall(r"\.claude/skills/[\w/.-]+\.(?:py|sh)", p.read_text(encoding="utf-8")):
                self.assertTrue((C.parent / s).exists(), f"{p}: {s}")
        for p in C.glob("agents/*.md"):
            f = self.front(p)
            self.assertEqual(f["name"], p.stem)
            self.assertLessEqual({s.strip() for s in f["skills"].split(",")}, skills, p)
            for a in re.findall(r"Agent\((.*?)\)", f["tools"]):
                self.assertLessEqual({x.strip() for x in a.split(",")}, agents)


@unittest.skipUnless(has("ezdxf"), "ezdxf not installed")
class Dxf(unittest.TestCase):
    def test_area_and_units(self):
        import ezdxf
        cad = load("skills/cad-bim-integration/scripts/inspect_cad.py")
        with tempfile.TemporaryDirectory() as d:
            for units, want in ((4, 20.0), (0, None)):
                doc = ezdxf.new(units=units)
                doc.modelspace().add_lwpolyline([(0, 0), (5000, 0), (5000, 4000), (0, 4000)], close=True, dxfattribs={"layer": "ROOM"})
                doc.modelspace().add_text("LIVING")
                doc.saveas(f"{d}/a.dxf")
                out = cad.dxf(f"{d}/a.dxf", None)
                self.assertEqual(out["areas"][0]["area_m2"], want)
                self.assertEqual(bool(out["warnings"]), want is None)
            self.assertEqual(cad.dxf(f"{d}/a.dxf", 0.001)["areas"][0]["area_m2"], 20.0)


@unittest.skipUnless(has("ifcopenshell"), "ifcopenshell not installed")
class Ifc(unittest.TestCase):
    def test_space_quantities(self):
        import ifcopenshell
        import ifcopenshell.api.pset, ifcopenshell.api.root, ifcopenshell.api.unit
        cad = load("skills/cad-bim-integration/scripts/inspect_cad.py")
        f = ifcopenshell.file(schema="IFC4")
        ifcopenshell.api.root.create_entity(f, ifc_class="IfcProject", name="P")
        ifcopenshell.api.unit.assign_unit(f, length={"is_metric": True, "raw": "MILLIMETERS"}, area={"is_metric": True, "raw": "METERS"},
                                          volume={"is_metric": True, "raw": "METERS"})
        s = ifcopenshell.api.root.create_entity(f, ifc_class="IfcSpace", name="101")
        q = ifcopenshell.api.pset.add_qto(f, product=s, name="Qto_SpaceBaseQuantities")
        ifcopenshell.api.pset.edit_qto(f, qto=q, properties={"NetFloorArea": 20.0, "Height": 3000.0})
        with tempfile.TemporaryDirectory() as d:
            f.write(f"{d}/a.ifc")
            out = cad.ifc(f"{d}/a.ifc")
        self.assertEqual(out["spaces"][0]["quantities_si"], {"NetFloorArea": 20.0, "Height": 3.0})


@unittest.skipUnless(has("pypdf"), "pypdf not installed")
class Pdf(unittest.TestCase):
    def test_sheet(self):
        from pypdf import PdfWriter
        pdf = load("skills/architectural-drawing-analysis/scripts/inspect_pdf.py")
        w = PdfWriter()
        w.add_blank_page(width=420 * 72 / 25.4, height=297 * 72 / 25.4)
        with tempfile.TemporaryDirectory() as d:
            w.write(f"{d}/a.pdf")
            self.assertEqual(pdf.inspect(f"{d}/a.pdf")[0]["sheet"], "A3")
        self.assertEqual(pdf.SCALE.findall("SCALE 1 : 50 / 1:100"), ["1 : 50", "1:100"])


if __name__ == "__main__":
    unittest.main()
