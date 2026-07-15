# EconLife

A browser-based life simulation where household choices feed a shared city economy.

Control Alex and Sam independently, plan simultaneous activities, leave one person at home while the other crosses Bellweather, take separate jobs, work shifts, shop, borrow, save, and change public policy. Autonomous households and firms keep labor, goods, prices, wages, inventory, taxes, and credit moving around the player.

## Play

Serve the repository with any static HTTP server and open `index.html`.

```powershell
python -m http.server 5173
```

Then visit `http://localhost:5173`.

## Controls

- Click the ground to move.
- Click highlighted objects and choose **Do it** to queue activities.
- Use WASD or arrow keys for direct movement.
- Select Alex or Sam from the household panel; the other person keeps moving and completing their own queue.
- Use the city map to travel between home, workplaces, shops, the bank, cinema, and city hall.
- Pause or change simulation speed from the top-right controls.

## Economics

The simulation models household budgets, individual needs, job search, wages, production, inventories, adaptive prices, consumption, rent, debt, savings interest, taxes, public spending, productivity, unemployment, poverty, GDP, and inflation.

Five goals teach scarcity, opportunity cost, supply and demand, incentives, and inflation through play rather than blocking quizzes.

## Test

```powershell
pnpm install
pnpm exec playwright install chromium
pnpm test
```

The test suite covers economic invariants, 365-day stability, world interactions, a full Playwright gameplay journey, persistence, responsive overflow, failed network requests, console errors, canvas rendering, and serious/critical axe accessibility violations.
