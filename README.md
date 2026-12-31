# Island replenishment simulator

A small Monte Carlo simulation that answers one question: **for an island of a given size, which supply route is best?**

It compares three ways of supplying an island market from a mainland factory:

- **Direct, monthly**: full containers straight from the factory
- **Hub, weekly**: mixed pallets from a regional hub
- **Hub, fortnightly**: mixed pallets from a regional hub

**Try it:** https://iamhemanth01.github.io/island-replenishment-simulator/

## What you can do with it

- **Simulator**: pick an island size and see the recommended route, with the reasons in plain words.
- **All 25 islands**: run a whole network at once and see which islands go direct and which go through the hub.
- **Disruption test**: close a port or a hub, or cancel direct sailings, for one to six weeks, and see the sales lost on each route with and without a response (built-up stock, a backup route).
- **How it works**: what the model does, how to run it, how to read the results, and every assumption.

## How it works

For each route, the model plays out two years of the island's stock, week by week, 150 times, each with different random demand, promotions and shipping delays. A planner forecasts from recent sales and reorders; stock is sold oldest first and written off if it gets too old. The results are averaged and the routes are compared on total cost, fill rate, lead time, days of stock and shelf life left.

Every route faces exactly the same random demand, so the comparison is like for like.

## What is in this repository

| File | What it is |
|---|---|
| `index.html` | The simulator. One self-contained page; the model runs in the browser. No install, no server. |
| `simulate.py` | The same model in Python (needs `numpy`). Runs all 25 islands plus sensitivity checks: `python3 simulate.py` |
| `results.csv` | Output of the Python run. |
| `control-tower.html`, `ct/` | Foresight, the control tower prototype (see below). |

## Foresight: AI control tower and digital twin (prototype)

**Try it:** https://iamhemanth01.github.io/island-replenishment-simulator/control-tower.html

A second page, `control-tower.html`, is Foresight: a prototype of an AI-first control tower with a digital twin behind it. It runs on a sample network that mixes road, sea and air: two plants, two hubs, mainland cities served by truck and island markets served by vessel.

The idea: the AI watches the network, tests each possible action in the digital twin, and brings the planner one explained decision at a time. The planner approves.

- **Control tower**: an AI briefing for the day (with what the AI checked and tested), the KPIs you choose to track (with your own targets, and where each ends the day at the current rate), a map of the vehicles on the move, and the top decisions ranked by what acting is worth. Each decision opens as a card: the situation, why it matters, the recommendation with its cost and the sales it protects, and the options that were tested and rejected. Approve, pick another option, or dismiss with a reason. Issues where no action pays back are kept out of the way.
- **Trips**: transport's own decisions, before a delay happens. Prevent (ask carriers about trips that may slip or are stuck at customs, speed up the ones that pay back), load better (combine or skip half-empty trucks, tested for shortages and for the trucks that run later because of it), inform (tell a destination early when speeding up does not pay), close (proof of delivery, and claims for damaged or missing cases). Stock is never moved between islands, because that means export and import. Any trip opens its details: map, value, ETD, ETA, weight, volume, space used, proof of delivery with pictures and retailer signatures (illustrations), last update, appointment, carrier contact, port free time, documents, orders and customers, contents, freight cost, carbon. Every row on the screen shows how long there is to decide.
- **Inventory (S&OE)**: sales and operations execution, the layer between today's fixes and the monthly plan. Last week's demand, supply and stock against plan; what to adjust for the next three weeks where demand has drifted (order more, or order ahead of the usual date); approved adjustments in review; and what to raise with S&OP because the plan itself looks wrong. Any location opens its details, with the next three weeks of stock drawn in every future.
- **Simulation**: pick a parameter from a drop-down and, where it applies, a place from a second one, type a value, add as many as needed and run the scenario. Runs are kept in a list (up to 8). Each gets a recommendation, and any two sides, marked A and B, are compared in one table and on two maps. What changes and what we can do share the same drop-down. Each result shows on time in full. A run shows its steps with their results; the steps are paced to about 6 seconds so they can be read, although the calculation itself is faster. *Download Excel* saves the scenario on screen as a workbook with a summary, the plan in detail (trucks, loads, places and cost parts for Transport; orders, places, stock and all 20 futures for Demand), every scenario run so far, and every assumption; `ct/xlsx.js` writes it in the browser with no library. *Transport* plans tomorrow's trucks: fuel price, mileage, driver wages, maintenance, tolls, insurance, lease, carrier rates, fees, orders by place, missing trucks, truck sizes, longer roads and rules. *Demand and supply* covers the next weeks: demand by region or place, late trucks and vessels, a closed hub or port, freight, holding cost and margin. It tests every mix of the allowed options (change orders, order early, fly, use the other hub) in 20 possible futures, and compares profit, lost sales, on time in full, order fill, cash in stock and cost to serve. Inventory (S&OE) can open it with a drifted place filled in. Truck cost shares and all other figures are assumptions.
- **Analytics**: how the last 7, 14 or 30 days went, or any dates picked in a calendar, and why, for all 35 locations or any set of them. Three dashboards of 10 or 11 charts (service, transport, inventory), among them a location scorecard, lost sales by cause, demand against plan, a carrier scorecard with cost, carbon, stock turns and sales at risk. Every chart opens full screen, with more rows and its figures below. Choose 2 to 5 locations and the trends show a line for each. Search in plain English, such as "late deliveries in Mexico, last 7 days": it reads the topic, the places and the dates, shows the charts that fit, and lists what it understood as tags you can remove. The usual filters are behind the Filters button. Select Edit to build your own dashboard. The insights are written from the figures by rules, not by a language model.
- **Master data**: the facts behind every decision, in ten tables: locations, customers, products (100, as fast, medium and slow sellers), carriers (those in use today and those that can step in), contracts, vehicles and equipment, stock rules, ports and customs, contacts, and targets and costs. Each can be searched, filtered and downloaded to Excel. Network figures are read from the same source as the other screens. Uploading only checks a file's columns; it does not change the page. Names, contacts and terms are made up.
- **Settings**: roles and access, where an administrator can create, change and delete roles of their own; enforced in the page only, a real build would enforce them on the server. Workflows show the human in the loop (HITL): the AI recommends, a person approves every decision, and each rule says who decides. One activity and audit log records what people, the AI and the rules did, each with date, time to the second, base and the location concerned, with filters and an Excel download; it lasts until the page is reloaded.
- **Copilot**: ask about today, type "what if Kingston hub closes for 2 weeks" to build and run a scenario, or "add a chart of late deliveries" to add a dashboard tile. The explanations are written from the twin's numbers by built-in wording; with an API key in Settings a language model writes them from the same numbers. The key is kept in the browser tab only.

How options are tested: everything up to today is fixed. From tonight, demand, delays and arrival estimates are drawn again in 20 possible futures, and each option is compared with doing nothing in the same future. An option is recommended only if its average profit is positive and it pays back in at least half of them.

The engine is in `ct/engine.js`, the one-day truck planner in `ct/day.js` and the network in `ct/network-island.js`. `node ct/check.js` runs the data checks (stock balance, trip loads, cost totals, scenario behaviour). The data is synthetic and every figure is an assumption. The map needs an internet connection for its background; without one the page draws a plain map itself.

## Important

This is an **illustrative model**. Every input (prices, freight rates, demand patterns, island sizes) is an assumption, listed at the top of `simulate.py`. It is not based on any company's actual data. It looks at one island at a time, assumes the hub always has stock, and models sea freight only.

Every 45 seconds an alert or a notification pops up on screen, to show how they would arrive. They are simulated from the sample data; switch them off in the Alerts panel.

Settings has a **Connected systems (MCP)** page: which systems the Copilot may read from, and whether it may write after approval. It is a mock-up: no system is contacted, and the answers come from the sample data. When a system is switched off, the Copilot says it cannot read from it.
