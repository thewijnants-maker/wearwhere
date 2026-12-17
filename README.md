# WEARWHERE inventory staging component

Internal, fail-closed staging for HQ-IR-001. It normalizes supported public-source candidate rows, strips tracking parameters, rejects unsupported availability/image-rights claims, deduplicates by a stable merchant/item key, blocks conflicting or stale checkpoints, and exposes a bounded retry decision.

It does not crawl websites, contact merchants, copy images, write to Google Sheets, promote rows to Verified Inventory, or activate production routing.

Invocation:

    node src/cli.mjs INPUT.json [PRIOR.json]
    npm test

Inputs must retain availability unknown, image rights unverified and image URL null. Outputs remain internal only and pending independent review.

Version 0.1.0. Task HQ-IR-001. Status: internal producer artifact; independent QA required before any integration.
