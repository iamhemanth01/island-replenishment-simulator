"""
Caribbean island replenishment: Monte Carlo simulation
=======================================================
Question: for an island of a given size, which way of serving it is best?
  A. Direct, monthly      - full containers from the factory, ordered every 4 weeks
  B. Hub, weekly          - mixed pallets from the regional hub, ordered every week
  C. Hub, fortnightly     - mixed pallets from the regional hub, ordered every 2 weeks

Method: a week-by-week simulation of one island's stock, for fast, medium and
slow-selling products. Each run draws random weekly demand, a slowly drifting
demand level, promotions and transit delays. Planners forecast from recent
sales and order up to a target; stock ships, ages (oldest sold first), and is
written off if it gets too old. We record cost, service and freshness.
Every option faces exactly the same random demand and promotions, so the
comparison is like for like.

EVERY INPUT BELOW IS AN ASSUMPTION for illustration. Replace with actual data.
Run:  python3 simulate.py            (about a minute)
"""
import csv, math, pathlib, sys
from collections import deque
import numpy as np

# ---------------------------------------------------------------- assumptions
A = dict(
    price=25.0,            # $ sales value per case
    cogs=15.0,             # $ cost of goods per case (60% of sales)
    margin=0.35,           # margin lost on a case we fail to supply
    carry=0.12,            # stock carrying cost, share of cost of goods a year
    container=2400,        # cases in a full container
    pallet=120,            # cases on a pallet
    # products on an island: (number, share of volume, volatility multiplier, promoted?)
    classes=((8, 0.60, 1.0, True), (12, 0.30, 1.5, True), (20, 0.10, 2.5, False)),
    hub_layer=20,          # the hub picks in layers of 20 cases; direct ships whole pallets
    drift_rho=0.95, drift_sd=0.05,   # demand level drifts by about +/-16% over time
    forecast_alpha=0.2,    # planners forecast from recent sales
    shelf_weeks=52,        # total shelf life
    max_age_sale=36,       # older than this cannot be sold and is written off
    factory_age=(4, 16),   # weeks old when it leaves the factory (8-week runs)
    z=1.65,                # safety factor used by every option (95% target)
    promo_start=0.06,      # chance a promotion starts in a given week
    promo_weeks=2,
    promo_uplift=1.5,
    promo_notice=3,        # weeks of warning planners get before a promotion
    # direct lane
    direct_review=4, direct_lead=5,
    direct_delay=((0, .75), (1, .20), (2, .05)),
    # hub lane
    hub_lead=1,
    hub_delay=((0, .90), (1, .10)),
    hub_stock_weeks=3.0,   # pooled stock held at the hub for this island
    hub_inbound_weeks=2.0, # factory to hub sailing
    factory_to_hub=2600.0, # $ per full container, high-volume lane
    hub_inbound_fill=0.92,
    hub_handling=0.30,     # $ per case
    feeder_per_pallet=110.0,
    shipment_fee=500.0,    # $ per shipment: customs entry, documents, minimum charges
)

def direct_rate(sales_m):
    """$ per container, factory to island. Small ports cost more to reach."""
    return 4000 + 3000 * math.exp(-sales_m / 12)

def demand_cv(sales_m):
    """Week-to-week demand volatility. Smaller islands are more volatile."""
    return 0.20 + 0.40 * math.exp(-sales_m / 15)

ISLANDS_M = [64, 47, 41, 31, 27, 20, 18, 16, 14, 13, 12, 11, 10, 9,
             9, 8, 8, 7, 7, 6, 6, 5, 4, 4, 3]          # $M a year, sums to 400
OPTIONS = {"Direct, monthly": ("direct", 4), "Hub, weekly": ("hub", 1), "Hub, fortnightly": ("hub", 2)}
WARMUP, YEARS = 52, 2

def draw(rng, table):
    r, acc = rng.random(), 0.0
    for v, p in table:
        acc += p
        if r < acc:
            return v
    return table[-1][0]

def simulate(sales_m, lane, review, runs, seed, a=A, direct_rate_fn=direct_rate):
    """One island, one way of serving it. Returns cost, service and freshness."""
    mu_island = sales_m * 1e6 / a["price"] / 52            # cases a week, whole island
    cv_island = demand_cv(sales_m)
    lead = a["direct_lead"] if lane == "direct" else a["hub_lead"]
    delays = a["direct_delay"] if lane == "direct" else a["hub_delay"]
    lot = a["pallet"] if lane == "direct" else a["hub_layer"]
    horizon = review + lead
    T = WARMUP + 52 * YEARS
    # one representative product per class, scaled by the number of products in the class
    classes = [(n, mu_island * share / n, cv_island * mult, promoted)
               for n, share, mult, promoted in a["classes"]]
    tot = dict(demand=0.0, sold=0.0, written=0.0, shipped=0.0, ships=0, containers=0,
               stock=0.0, transit=0.0, age=0.0)
    for run in range(runs):
        rng = np.random.default_rng(seed + run)             # same market for every option
        level = np.exp(_ar1(rng, T, a["drift_rho"], a["drift_sd"]))   # slow drift in demand
        promo = np.zeros(T + horizon + 2, bool)
        t = 0
        while t < T:
            if rng.random() < a["promo_start"]:
                promo[t:t + a["promo_weeks"]] = True; t += a["promo_weeks"]
            else:
                t += 1
        noise = [rng.lognormal(-0.5 * math.log(1 + cv * cv), math.sqrt(math.log(1 + cv * cv)), T)
                 for _, _, cv, _ in classes]
        rng2 = np.random.default_rng(10_000_000 + seed + run)  # option-specific draws
        state = [dict(stock=deque([(-10.0, 2 * mu)]), on_hand=2 * mu, pipe=[], fc=mu) for _, mu, _, _ in classes]
        for t in range(T):
            live = t >= WARMUP
            order_cases = 0.0
            delay = draw(rng2, delays) if t % review == 0 else 0
            made = t - rng2.uniform(*a["factory_age"]) - (0 if lane == "direct" else a["hub_inbound_weeks"] + a["hub_stock_weeks"])
            for k, (n, mu, cv, promoted) in enumerate(classes):
                st = state[k]
                for arr in [x for x in st["pipe"] if x[0] <= t]:
                    st["stock"].append((arr[1], arr[2])); st["on_hand"] += arr[2]
                st["pipe"] = [x for x in st["pipe"] if x[0] > t]
                while st["stock"] and t - st["stock"][0][0] > a["max_age_sale"]:   # too old to sell
                    _, q = st["stock"].popleft(); st["on_hand"] -= q
                    if live: tot["written"] += q * n
                up = a["promo_uplift"] if (promoted and promo[t]) else 1.0
                d = mu * level[t] * noise[k][t] * up
                need, sold = d, 0.0
                while need > 1e-9 and st["stock"]:                                  # oldest first
                    m, q = st["stock"][0]
                    take = min(q, need)
                    if live: tot["age"] += take * (t - m) * n
                    sold += take; need -= take; st["on_hand"] -= take
                    if take >= q - 1e-9: st["stock"].popleft()
                    else: st["stock"][0] = (m, q - take)
                in_transit = sum(x[2] for x in st["pipe"])
                if live:
                    tot["demand"] += d * n; tot["sold"] += sold * n
                    tot["stock"] += st["on_hand"] * n; tot["transit"] += in_transit * n
                st["fc"] += a["forecast_alpha"] * (d / up - st["fc"])               # planner's forecast
                if t % review == 0:
                    # promotions are only known inside the notice window
                    known = sum((a["promo_uplift"] if (promoted and promo[t + j] and j <= a["promo_notice"]) else 1.0)
                                for j in range(1, horizon + 1))
                    target = st["fc"] * known + a["z"] * cv * st["fc"] * math.sqrt(horizon)
                    q = target - st["on_hand"] - in_transit
                    if q > 0:
                        q = math.ceil(q / lot) * lot
                        st["pipe"].append((t + lead + delay, made, q))
                        order_cases += q * n
            if order_cases > 0 and live:
                tot["shipped"] += order_cases; tot["ships"] += 1
                tot["containers"] += math.ceil(order_cases / a["container"])
    weeks = runs * 52 * YEARS
    sold = tot["sold"]; lost = tot["demand"] - sold
    if lane == "direct":
        freight = tot["containers"] * direct_rate_fn(sales_m)       # pay for whole containers
        extra_stock = 0.0
        fill_of_container = tot["shipped"] / (tot["containers"] * a["container"])
    else:
        per_case = a["factory_to_hub"] / a["container"] / a["hub_inbound_fill"] + a["hub_handling"] \
                   + a["feeder_per_pallet"] / a["pallet"]
        freight = tot["shipped"] * per_case
        extra_stock = (a["hub_stock_weeks"] + a["hub_inbound_weeks"]) * tot["demand"] / weeks
        fill_of_container = a["hub_inbound_fill"]
    fees = tot["ships"] * a["shipment_fee"]
    avg_stock = tot["stock"] / weeks + tot["transit"] / weeks + extra_stock
    carrying = avg_stock * a["cogs"] * a["carry"] * YEARS * runs
    writeoff = tot["written"] * a["cogs"]
    lost_margin = lost * a["price"] * a["margin"]
    sales = sold * a["price"]
    return dict(
        freight_pct=100 * (freight + fees) / sales,
        carrying_pct=100 * carrying / sales,
        writeoff_pct=100 * writeoff / sales,
        cost_to_serve_pct=100 * (freight + fees + carrying + writeoff) / sales,
        lost_margin_pct=100 * lost_margin / sales,
        total_pct=100 * (freight + fees + carrying + writeoff + lost_margin) / sales,
        fill_pct=100 * sold / tot["demand"],
        stock_days=avg_stock / (tot["demand"] / weeks) * 7,
        shelf_left_pct=100 * (1 - tot["age"] / sold / a["shelf_weeks"]),
        container_fill_pct=100 * fill_of_container,
    )

def _ar1(rng, T, rho, sd):
    x = np.zeros(T); e = rng.normal(0, sd, T)
    for t in range(1, T): x[t] = rho * x[t - 1] + e[t]
    return x

def run_all(runs=200, seed=2026, a=A, direct_rate_fn=direct_rate):
    rows = []
    for i, s in enumerate(ISLANDS_M):
        res = {name: simulate(s, lane, rev, runs, seed + 1000 * i, a, direct_rate_fn)
               for name, (lane, rev) in OPTIONS.items()}
        best = min(res, key=lambda k: res[k]["total_pct"])
        for name, r in res.items():
            rows.append(dict(island=i + 1, sales_m=s, option=name, best=(name == best), **r))
    return rows

def tiers(rows):
    out = {k: [] for k in OPTIONS}
    for r in rows:
        if r["best"]: out[r["option"]].append(r["sales_m"])
    return out

if __name__ == "__main__":
    here = pathlib.Path(__file__).resolve().parent
    runs = int(sys.argv[1]) if len(sys.argv) > 1 else 200
    rows = run_all(runs)
    with open(here / "results.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader()
        for r in rows: w.writerow({k: (round(v, 2) if isinstance(v, float) else v) for k, v in r.items()})
    print(f"{'island $M':>9} {'option':<18}{'cost-to-serve':>14}{'freight':>9}{'carry':>7}{'w-off':>7}{'lost mgn':>9}{'total':>7}{'fill':>7}{'days':>6}{'shelf':>7}{'cont':>6}")
    for r in rows:
        print(f"{r['sales_m']:>9} {r['option']:<18}{r['cost_to_serve_pct']:>13.1f}%{r['freight_pct']:>8.1f}%{r['carrying_pct']:>6.1f}%{r['writeoff_pct']:>6.1f}%{r['lost_margin_pct']:>8.1f}%{r['total_pct']:>6.1f}%{r['fill_pct']:>6.1f}%{r['stock_days']:>6.0f}{r['shelf_left_pct']:>6.0f}%{r['container_fill_pct']:>5.0f}%{'  <- best' if r['best'] else ''}")
    t = tiers(rows)
    print("\nBest option by island (annual sales, $M):")
    for k, v in t.items(): print(f"  {k:<18} {len(v):>2} islands  {v}")
    # sensitivity: does the answer hold if key assumptions move?
    print("\nSensitivity (islands per option: direct / hub weekly / hub fortnightly):")
    def count(rows): return " / ".join(str(len(v)) for v in tiers(rows).values())
    print("  base case                       ", count(rows))
    for label, change in [("hub costs +20%", dict(factory_to_hub=A["factory_to_hub"] * 1.2, hub_handling=A["hub_handling"] * 1.2, feeder_per_pallet=A["feeder_per_pallet"] * 1.2)),
                          ("hub costs -20%", dict(factory_to_hub=A["factory_to_hub"] * .8, hub_handling=A["hub_handling"] * .8, feeder_per_pallet=A["feeder_per_pallet"] * .8)),
                          ("shipment fee doubled", dict(shipment_fee=1000.0)),
                          ("no promotions", dict(promo_start=0.0))]:
        print(f"  {label:<32}", count(run_all(max(40, runs // 4), a={**A, **change})))
    print(f"  {'same direct rate for every island':<32}", count(run_all(max(40, runs // 4), direct_rate_fn=lambda s: 5000.0)))
