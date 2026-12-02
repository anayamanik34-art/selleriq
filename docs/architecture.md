# SellerIQ Architecture

## Data flow

```mermaid
flowchart LR
    A[Etsy order CSV] --> B[Browser CSV parser]
    B --> C[Validated order records]
    C --> D[Browser localStorage]
    D --> E[Profit and fee calculations]
    E --> F[Dashboard, product analysis, reports]
    G[Seller action] --> H{Optional external feature}
    H -->|AI advisor| I[Anthropic API using seller key]
    H -->|License check| J[Gumroad]
```

## Trust and privacy boundary

- Order data and settings are processed and stored in the browser on the current device; there is no SellerIQ application server or account.
- The optional AI advisor sends the user's prompt and a relevant sales summary directly to Anthropic using the user's own key.
- Pro license activation contacts Gumroad. Those external requests are separate from local order analysis.
- Browser storage is not a backup and does not synchronize between devices. Users should export a backup before clearing site data.

## Verification boundary

Browser checks cover a deterministic demo dashboard, product analysis, and price-calculator output. They do not verify current Etsy fee rules or the accuracy or completeness of a user's exports.
