# SellerIQ – Profit Intelligence for Etsy Sellers

[![Quality checks](https://github.com/anayamanik34-art/selleriq/actions/workflows/quality.yml/badge.svg)](https://github.com/anayamanik34-art/selleriq/actions/workflows/quality.yml)

**🔗 Live app: [selleriq.eksochanalytics.com](https://selleriq.eksochanalytics.com)**

Etsy sellers often don't know their real profit: fees, shipping and discounts hide in the order exports. Upload your Etsy orders CSV and SellerIQ shows what you actually made. Order analysis runs in your browser. Optional AI sends your prompt and a relevant sales summary directly to Anthropic using your own API key; Pro activation contacts Gumroad. See the privacy page for details.

![SellerIQ dashboard](media/1-dashboard.png)

## Architecture and privacy

See [the architecture notes](docs/architecture.md) for the browser data flow and the boundary around optional Anthropic and Gumroad requests.

## Features

- 📊 **Profit dashboard** built from your Etsy order export
- 📦 **Product-level profitability**: see which items really make money
- 📣 **Advertising** and 📈 **forecast** views
- 🧮 **Price calculator** to test prices before you list
- 🛍️ **Demo shop** to explore without uploading anything
- 🔒 **No SellerIQ server or account:** records stay in browser storage; optional AI and Pro activation contact Anthropic and Gumroad.
- 📱 **Installable web app (PWA)** that works offline

## Built with

JavaScript, HTML and CSS · service worker for offline use · hosted on GitHub Pages

---

Part of [Eksoch Analytics](https://github.com/anayamanik34-art): free, privacy-first tools for small businesses. Not affiliated with or endorsed by Etsy, Inc.

## Screenshots

- [Profit dashboard](media/1-dashboard.png)
- [Product analysis](media/2-products.png)
- [Advertising analysis](media/3-advertising.png)

## Business value

Turning order exports into product-level profit and advertising views can help sellers evaluate prices and product mix with more context than revenue alone. Results depend on the completeness of the seller's export and cost assumptions.

## Automated checks

Browser tests cover the deterministic demo dashboard, product analysis, and price-calculator interaction. Run them with `npm install`, `npx playwright install chromium`, and `npm run test:e2e`. GitHub Actions runs them on pushes and pull requests.

## Use the app

Open the live app above and start with the demo shop. To analyze your own store, export orders from Etsy and upload the CSV in the app; install the PWA from a supported browser if desired.
