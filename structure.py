"""Inspect the current checkout without building it. Reject source shapes we cannot account for."""

from __future__ import annotations

import hashlib
import os
import re
import runpy
import subprocess
import threading
from collections import Counter
from pathlib import Path

ROOT = Path("/home/ark/nightingale")
_FRONTIER_LOAD = threading.Lock()
SOURCES = {
    "cards": "docs/atlas/README.md",
    "atlas": "docs/atlas/coupling-map.md",
    "system": "crates/ng-contract/src/system.rs",
    "catalog": "crates/ng-contract/src/catalog.rs",
    "scope": "crates/ng-contract/src/scope.rs",
    "table": "crates/ng-validate/src/body/table.rs",
    "anatomy": "crates/ng-validate/src/body/anatomy.rs",
    "schema": "crates/ng-validate/src/body/schema.rs",
    "pins": "crates/ng-validate/tests/body.rs",
}


def _check(ok, description):
    if not ok:
        raise ValueError("Source census mismatch: " + description)


def _words(camel):
    return re.sub(r"(?<=[a-z])(?=[A-Z])", " ", camel)


def _systems(src):
    atlas = {
        code: (title, scope)
        for code, title, scope in re.findall(
            r"^\| (\w\w) \| \[([^]]+)]\([^)]+\) \| ([^|]+) \|$", src["cards"], re.MULTILINE
        )
    }
    systems = []
    for rust, card, placement in re.findall(r'(\w+) = "([A-Z]{2})", (slice|held);', src["system"]):
        name = _words(rust)
        crate = "ng-" + name.lower().replace(" ", "-")
        cargo = ROOT / "crates" / crate / "Cargo.toml"
        title, scope = atlas[card]
        systems.append(
            {
                "id": card,
                "name": name,
                "title": title,
                "scope": scope,
                "rust": rust,
                "crate": crate if cargo.is_file() else None,
                "slice": placement == "slice",
            }
        )
    _check({s["id"] for s in systems} == atlas.keys(), "atlas cards and owner brands")
    return systems


def _arrows(src, cards):
    atlas = {
        n: m.groups()
        for n, line in enumerate(src["atlas"].splitlines(), 1)
        if (m := re.fullmatch(r'  (\w\w) -- "(.+)" --> (\w\w)', line))
    }
    rust = src["catalog"]
    block = rust.split("coupling_map! {", 1)[1].split("\n}", 1)[0]
    records = re.split(r"(?m)^    (?=\d+ )", block)[1:]
    arrows = []
    for row in records:
        n, sender, receiver, label, rest = re.fullmatch(
            r'(\d+) (\w+) => (\w+), "([^"]+)",\s*(.*);\s*', row, re.DOTALL
        ).groups()
        origin, target = cards[sender], cards[receiver]
        line = int(n)
        _check(atlas[line] == (origin, label, target), f"catalog/atlas arrow {n}")
        slice_status, slice_reason, body = re.fullmatch(
            r'(\w+)(?:\s+"([^"]+)")?,\s*(.*)', rest, re.DOTALL
        ).groups()
        relation = re.fullmatch(r'relation\s+"([^"]+)"', body)
        wired = [
            {"name": f, "unit": u, "ticket": int(t), "projection": p}
            for f, p, u, t in re.findall(r"(\w+)(?: @ (\w+))?: ([\w<>, ]+?) => (\d+)", body)
        ]
        held = [
            {"name": f, "unit": u, "holder": cards[h], "reason": r}
            for f, u, h, r in re.findall(r'(\w+): ([\w<>, ]+?) => (\w+)\s+"([^"]+)"', body)
        ]
        _check(all(f["holder"] in (origin, target) for f in held), f"holder of {n}")
        _check(bool(relation) or (body.count("=>") == len(wired) + len(held) > 0), f"fields of {n}")
        status = "relation" if relation else "mixed" if wired and held else "wired" if wired else "held"
        arrows.append(
            {
                "id": line,
                "from": origin,
                "to": target,
                "name": label,
                "status": status,
                "slice": slice_status,
                "sliceReason": slice_reason or "",
                "reason": relation[1] if relation else "",
                "wired": wired,
                "held": held,
            }
        )
    _check([a["id"] for a in arrows] == list(atlas), "direct couplings")
    expected = re.findall(r'\((\d+), "(\w+)", "([A-Z]{2})"\)', rust.split("let plan:")[1].split("];")[0])
    _check(
        [(str(a["id"]), f["name"], f["holder"]) for a in arrows for f in a["held"]] == expected,
        "held field plan",
    )
    return arrows


def _anatomy(body):
    sites = {
        key: {
            "id": key,
            "name": name,
            "kind": kind,
            "height": float(height),
            "parent": None,
            "tissue": None,
            "spaces": {},
            "networks": [],
            "enclosure": None,
        }
        for key, kind, name, height in re.findall(
            r'let (\w+) = map\.site::<(\w+)>\("([^"]+)", at\(([-.\d]+)\)\?\);', body
        )
    }
    _check(len(sites) == body.count("map.site::"), "anatomy sites")
    for bed, tissue in re.findall(r"\(&(\w+), Tissue::(\w+)\)", body):
        sites[bed]["tissue"] = tissue

    def ids(text):
        return re.findall(r"(\w+)\.id\(\)", text)

    for children, parent in re.findall(r"for site in \[([^]]+)] \{\s*map.contain\((\w+).id", body):
        for child in ids(children):
            sites[child]["parent"] = parent
    for parent, child in re.findall(r"map.contain\((\w+).id\(\), (\w+).id\(\)\);", body):
        sites[child]["parent"] = parent
    _check([s["id"] for s in sites.values() if not s["parent"]] == ["body"], "containment")
    for enclosure, names in re.findall(r"map\.enclose\(\s*&(\w+),\s*&\[([^]]+)]", body):
        for key in ids(names):
            sites[key]["enclosure"] = enclosure

    edges = []

    def edge(network, a, b, valve=False):
        for node in (sites[a], sites[b]):
            if network not in node["networks"]:
                node["networks"].append(network)
        edges.append({"from": a, "to": b, "network": network, "valve": valve})

    for pairs, verb, net in re.findall(
        r"for \(from, to\) in \[([^]]+)] \{\s*map\.(valve|connect)\((?:Network::(\w+), )?from, to\);", body
    ):
        for a, b in re.findall(r"\((\w+)\.id\(\), (\w+)\.id\(\)\)", pairs):
            edge(net or "Vascular", a, b, verb == "valve")
    for group, operations in re.findall(r"for bed in (\[[^]]+]|beds) \{([^}]+)\}", body):
        if group == "beds":
            group = re.search(r"let beds = \[([^]]+)]", body)[1]
        for name in ids(group):
            for net, a, b in re.findall(
                r"map\.connect\(Network::(\w+), (\w+), (\w+)\);", operations.replace(".id()", "")
            ):
                edge(net, name if a == "bed" else a, name if b == "bed" else b)
    for net, a, b in re.findall(r"map\.connect\(Network::(\w+), (\w+).id\(\), (\w+).id\(\)\);", body):
        edge(net, a, b)
    return sites, edges


def _applies(group, site):
    kind, nets = site["kind"], site["networks"]
    if group == "Blood":
        return "Vascular" in nets
    if group in ("Urinary", "Alimentary"):
        return kind == "VesselSegment" and ("Gut" if group == "Alimentary" else "Urinary") in nets
    if group == "Airway":
        return group in nets
    if "<" in group:
        rule, tissue = group[:-1].split("<")
        return kind == "CapillaryBed" and (site["tissue"] == tissue) == (rule == "Beds")
    return kind == group


def _pools(src, sites):
    scope, schema = src["scope"], src["schema"]
    allowed = {
        kind: re.findall(r"Space::(\w+)", places)
        for kind, places in re.findall(r"Class::(\w+) => &\[([^]]*)]", scope.split("impl Space {", 1)[1])
    }
    watery = re.findall(r"Space::(\w+)", scope.split("fn holds_water(self)")[1].split("}")[0])
    for site in sites.values():
        for space in allowed[site["kind"]]:
            if space in watery:
                site["spaces"][space] = ["Water"]

    block = schema.split("placements! {schema;", 1)[1].split("}", 1)[0]
    for species, places in re.findall(r"\[([^]]+)] in \[([^]]+)];", block):
        for place in places.split(","):
            group, space = place.strip().split(": ")
            for site in sites.values():
                if _applies(group, site) and space in allowed[site["kind"]]:
                    site["spaces"].setdefault(space, []).extend(re.findall(r"\w+", species))

    by_name = {s["name"]: s for s in sites.values()}
    for name, target, space in re.findall(r"schema.pool::<(\w+)>\((.*?), (\w+(?:::\w+)?)\)\?;", schema):
        if target == "body":
            targets = [sites["body"]]
        elif target == "heat":
            heat = re.search(r"for heat in \[([^]]+)]", schema)[1]
            targets = [sites["body"], *(by_name[n] for n in re.findall(r'"([^"]+)"', heat))]
        else:
            targets = [by_name[re.search(r'"([^"]+)"', target)[1]]]
        spaces = (
            [space.split("::")[1]]
            if space != "space"
            else re.findall(r"Space::(\w+)", re.search(r"for space in \[([^]]+)]", schema)[1])
        )
        for s in targets:
            for key in spaces:
                s["spaces"].setdefault(key, []).append(name)
    counts = Counter()
    for site in sites.values():
        for space, species in site["spaces"].items():
            _check(len(species) == len(set(species)), f"duplicate species in {site['id']} {space}")
            counts[space] += len(species)
    expected = re.search(r"sites (\d+), sites with a pool (\d+), pools (\d+), by space \{([^}]+)}", src["pins"])
    stores = [site for site in sites.values() if site["spaces"]]
    _check(
        (len(sites), len(stores), sum(counts.values())) == tuple(map(int, expected.groups()[:3])),
        "sites and pools",
    )
    _check(counts == {k: int(v) for k, v in re.findall(r"(\w+): (\d+)", expected[4])}, "pools by space")
    return stores, counts


def _route_places(src, sites):
    by_name = {s["name"]: key for key, s in sites.items()}
    processes = src["pins"].split("const PROCESSES:")[1].split("];")[0]
    routes = {
        name: (by_name[location], space)
        for name, location, space in re.findall(r'\(\s*"([^"]+)",\s*"([^"]+)",\s*Space::(\w+),', processes)
    }
    schema = src["schema"]
    boundaries = schema.split("fn boundaries(")[1]
    bindings = dict(re.findall(r'let (\w+) = site::<\w+>\("([^"]+)"\)', boundaries))
    for name, place, space in re.findall(r'boundary::<\w+>\("([^"]+)", \w+, (\w+), Space::(\w+)', boundaries):
        routes[name] = (by_name[bindings[place]], space)
    lists = {
        name: re.findall(r'"([^"]+)"', values)
        for name, values in re.findall(r"const (\w+): \[&str; \d+] = \[([^]]+)]", schema)
    }
    for group in re.findall(r"\.zip\(([A-Z_]+)\)", boundaries):
        for site, name in zip(lists["BEDS"], lists[group], strict=True):
            routes[name] = (by_name[site], "Cells")
    return routes


def _holds(src, sites):
    table = src["table"]
    routes = _route_places(src, sites)
    constants = dict(re.findall(r'const (\w+): &str = "([^"]+)";', table))
    offset = table.index("pub const HOLD_TABLE:")
    expected = re.findall(r"^        ([A-Z]{2} (?:Route|Pool)\(.*)$", src["pins"], re.MULTILINE)
    matched, ticketed, kept = [], [], []
    row = (
        r'(?m)^    (route|pool::<(\w+), ([\w<>]+)>)\(\s*(\w+),\s*("[^"]+"|\w+),'
        r'\s*("[^"]+"|\w+),\s*(?:Ticket\((\d+), (\w+)\)|Kept),\s*"([^"]+)",?\s*\),'
    )
    for m in re.compile(row).finditer(table, offset):
        method, species, group, card, item, fixes, ticket, owner, rows = m.groups()
        kind = "route" if method == "route" else "pool"
        if kind == "route":
            name = item.strip('"')
            site, space = routes[name]
            locations = [site]
            held = f"Route({item})"
        else:
            space = item
            locations = [k for k, s in sites.items() if _applies(group, s)]
            _check(
                locations and all(species in sites[k]["spaces"][space] for k in locations),
                f"{group}/{species}",
            )
            class_name = (
                group.replace("Beds<", "Tissue(").replace("Besides<", "Besides(").replace(">", ")")
                if "<" in group
                else f"Class({group})"
            )
            held = f"Pool({species}, {space}, {class_name})"
            name = f"{_words(species)} · {space} · {group}"
        release = f'Ticket({ticket}, "{owner}")' if ticket else "Kept"
        matched.append(f"{card} {held} {release} {rows}")
        target = ticketed if ticket else kept
        target.append(
            {
                "id": len(matched),
                "card": card,
                "kind": kind,
                "name": name,
                "species": species,
                "space": space,
                "sites": locations,
                "reason": constants[fixes] if not fixes.startswith('"') else fixes[1:-1],
                "ticket": int(ticket) if ticket else None,
                "owner": owner,
                "rows": rows,
                "line": table.count("\n", 0, m.start()) + 1,
            }
        )
    _check(
        len(matched) == len(re.findall(r"^    (?:route\(|pool::<)", table[offset:], re.MULTILINE))
        and matched == expected,
        "hold identities, release tickets, owners and body 01 row references",
    )
    count = sum(len(h["sites"]) for h in ticketed + kept if h["kind"] == "pool")
    return ticketed, kept, count


def structure():
    src = {name: (ROOT / path).read_text() for name, path in SOURCES.items()}
    systems = _systems(src)
    sites, networks = _anatomy(src["anatomy"])
    stores, counts = _pools(src, sites)
    cards = {s["rust"]: s["id"] for s in systems}
    arrows = _arrows(src, cards)
    holds, kept, held_pools = _holds(src, sites)
    # compile.rs::holder includes the held enclosure fluid in addition to the table declarations.
    enclosures = []
    policies = dict(re.findall(r"let (\w+) = Compliance::Held \{\s*card: (\w+)::CARD", src["anatomy"]))
    for site, policy in re.findall(r"map\.enclose\(\s*&(\w+),\s*&\[[^]]+],\s*(\w+)", src["anatomy"]):
        if policy in policies:
            enclosures.append({"site": site, "card": cards[policies[policy]]})
            held_pools += len(sites[site]["spaces"]["Fluid"])
    _check(f"held pools {held_pools}," in src["pins"], "expanded pool coverage")
    for system in systems:
        for field, items in [("holds", holds), ("kept", kept)]:
            system[field] = sum(h["card"] == system["id"] for h in items)
    substrates = [
        {"id": key, "name": name, "contributors": contributors}
        for key, name, contributors in re.findall(
            r"^\| (S\d+) \| (.+?) \| (.+?) \|$", src["atlas"], re.MULTILINE
        )
    ]
    return {
        "systems": systems,
        "sites": list(sites.values()),
        "stores": stores,
        "networks": networks,
        "arrows": arrows,
        "holds": holds,
        "kept": kept,
        "substrates": substrates,
        "pools": sum(counts.values()),
        "bySpace": counts,
        "heldPools": held_pools,
        "enclosures": enclosures,
        "sources": {path: hashlib.sha256(src[key].encode()).hexdigest() for key, path in SOURCES.items()},
    }


def tickets():
    # Reuse the tracker's strict grammar. A prose dependency is not a graph edge.
    # run_path temporarily registers a shared module name while dataclasses resolve annotations.
    with _FRONTIER_LOAD:
        frontier = runpy.run_path(str(ROOT / "tools/frontier"))
    items = frontier["load"](ROOT)
    groups = {t.name: group for group, pairs in frontier["classify"](items).items() for t, _ in pairs}
    names = {t.name for t in items.values()}
    _check(len(names) == len(items), "unique ticket ids")
    result = []
    for t in items.values():
        head = re.split(r"^## ", (ROOT / t.path).read_text(), maxsplit=1, flags=re.MULTILINE)[0]
        title = re.search(r"^#\s+(?:\d+:\s*)?(.+)", head, re.MULTILINE)
        freeze = re.search(r"Seat Freeze Rule `G`:\*\*\s*(.*)", head)
        deps, unparsed = [], []
        for wait in frontier["waits"](t, items):
            key = wait.what.rsplit(" (", 1)[0]
            if key in names:
                deps.append(key)
            else:
                unparsed.append(wait.what)
        result.append(
            {
                "id": t.name,
                "effort": t.effort,
                "number": t.number,
                "title": title[1] if title else t.name,
                "status": t.status,
                "kind": t.kind,
                "path": t.path,
                "group": groups.get(t.name, "closed"),
                "deps": deps,
                "unparsed": unparsed,
                "claimedBy": t.claimed_by,
                "freeze": re.sub(r"\[([^]]+)]\([^)]+\)", r"\1", freeze[1]) if freeze else None,
            }
        )
    return result


def in_flight():
    try:
        p = subprocess.run(
            ["python3", "-I", "tools/frontier", "--in-flight"],
            cwd=ROOT,
            env={**os.environ, "GIT_OPTIONAL_LOCKS": "0", "GH_PROMPT_DISABLED": "1"},
            text=True,
            check=False,
            capture_output=True,
            timeout=20,
        )
        problems = [line.strip() for line in p.stdout.splitlines() if "unavailable:" in line]
        return {"ok": p.returncode == 0, "text": p.stdout, "error": p.stderr.strip() or " ".join(problems)}
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {"ok": False, "text": "", "error": str(exc)}


if __name__ == "__main__":
    from graphlib import TopologicalSorter

    topology, issues = structure(), tickets()
    print({k: len(topology[k]) for k in ("systems", "sites", "networks", "stores", "arrows", "holds", "kept")})
    print("pools", topology["pools"], "arrows", Counter(a["status"] for a in topology["arrows"]))
    print("holds", Counter(h["card"] for h in topology["holds"]))
    ordered = list(TopologicalSorter({t["id"]: t["deps"] for t in issues}).static_order())
    print(
        len(ordered),
        "tickets",
        sum(len(t["deps"]) for t in issues),
        "edges",
        Counter(t["group"] for t in issues),
    )
    print("not edges", [t["id"] for t in issues if t["unparsed"]])
    print("seat freeze", [t["id"] for t in issues if t["freeze"]])
