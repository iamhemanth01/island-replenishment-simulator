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

## Important

This is an **illustrative model**. Every input (prices, freight rates, demand patterns, island sizes) is an assumption, listed at the top of `simulate.py`. It is not based on any company's actual data. It looks at one island at a time, assumes the hub always has stock, and models sea freight only.
