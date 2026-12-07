# Servizing Accounting Reports - Postman Collection

## Import
1. Extract this ZIP.
2. In Postman, Import `Servizing_Accounting_Reports.postman_collection.json`.
3. Import `Servizing_Krisumi_Test.postman_environment.json`.
4. Select the `Servizing - Krisumi Test Premise` environment.
5. If your API requires authentication, set `api_token` in the environment.
6. Confirm `baseUrl` points to the API gateway that exposes `/api/reports/*`.

## Configured premise and test data
- premise_id: `e133a420-f17d-11f1-9f35-037cf398a19a`
- resident_id: `000918588868604`
- unit_id: `A-001`
- vendor_id: `DEMO-VENDOR-001`
- date range: `2026-12-01` to `2026-12-06`
- as-of date: `2026-12-06`

The collection includes Trial Balance, Profit & Loss, Balance Sheet, Chart of Accounts, General Ledger (several relevant account IDs), AR Aging, AR Resident Statement, six AR invoice balance requests across the two AR runs, AP Aging, AP Vendor Statement, three AP invoice balance requests, GSTR-1, GSTR-2B, GSTR-3B, TDS Summary, TDS Register, and Vendor TDS Profile.

## Important
- All requests in this collection are GET requests and are read-only.
- `startDate` and `endDate` must use `YYYY-MM-DD`.
- Trial Balance and Balance Sheet require `endDate`.
- Profit & Loss and General Ledger require `startDate` and `endDate`.
- General Ledger also requires `premise_id` and `account_id`.
- AR invoice balance requires `premise_id` and `invoice_reference_id`.
- AR resident statement requires `premise_id` and `resident_id`.
- AP invoice balance requires `premise_id`, `vendor_id`, and `invoice_number`.
- AP vendor statement requires `premise_id` and `vendor_id`.
- Aging reports require `premise_id`; `asOfDate` is optional.
- GSTR-1 requires `premise_id`, `startDate`, and `endDate`.
- TDS Register requires `premise_id`; date filters are optional.
- Vendor TDS Profile requires `premise_id` and `vendor_id`.

The API routes and parameter names were taken from the supplied `reportap.js`. No assumptions have been made about response schemas.
