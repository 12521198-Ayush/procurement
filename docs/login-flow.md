# Procurement UI Login Flow

This document covers the procurement user (buyer/staff) login in the Next.js UI. Vendor sign-in and vendor invitation-link OTP flows are separate.

## At a glance

```mermaid
flowchart TD
    A[Open procurement UI] --> B{Cached user session?}
    B -- Yes --> C[AuthProvider restores user and active premise]
    C --> D[POST /procurement/auth/me refreshes user details in background]
    D --> E[Protected app opens]
    B -- No --> F[Login page: enter registered email or mobile]
    F --> G[POST /procurement/auth/otp/challenge]
    G -- Error --> F
    G -- Accepted --> H[Enter six-digit SMS code]
    H --> I[POST /procurement/auth/otp/verify]
    I -- Error --> H
    I -- Success --> J[Save access token, refresh token, and user]
    J --> K[Set user's default premise]
    K --> L[Replace route with /dashboard]
    E --> M{Protected API returns 401?}
    M -- No --> E
    M -- Yes --> N[Try refresh token and retry request once]
    N -- Refresh succeeds --> E
    N -- Refresh fails --> O[Clear local session and go to /login?expired=1]
```

## Interactive login

1. The login page starts in the **identifier** state. The user enters their registered email address or mobile number; the UI describes the code as being sent by SMS.
2. Submitting the form calls `POST /procurement/auth/otp/challenge` with `{ "identifier": "..." }`. The identifier is trimmed first.
3. On success, the page switches to the **OTP** state, displays the destination returned as `dispatched_to` when available, clears the six code fields, and starts a 30-second resend countdown. If the destination is not returned, the UI uses the neutral message “If the account exists, a code is on its way.”
4. The user enters the six-digit code. Digits advance focus; pasting a code fills the remaining boxes. When all six digits are present, verification starts automatically. The **Verify and continue** button also submits the code.
5. Verification calls `POST /procurement/auth/otp/verify` with the trimmed identifier and OTP.
6. If verification fails, the error is shown, all digits are cleared, and focus returns to the first field. If the challenge request fails, its error appears on the identifier screen.
7. A successful response is passed to the auth provider. It stores `access_token`, `refresh_token`, and the returned user, sets the user's default `premise_id` as the active premise, updates in-memory auth state, and replaces the route with `/dashboard`.

The user can return to the identifier screen with **Back**. After the countdown ends, **Resend code** repeats the challenge request and starts the countdown again. A challenge or verification request shows a busy indicator and disables the relevant submit action.

## Session and protected pages

- `AuthProvider` wraps the application. On startup it reads the cached user from local storage and restores the remembered active premise only if it is still assigned to that user; otherwise it falls back to the user's default premise.
- When a cached user exists, the provider calls `POST /procurement/auth/me` to refresh user details and permissions. This refresh runs in the background; a failed `/me` request is ignored at this stage.
- The login page redirects an already-authenticated user to `/dashboard`. Protected app routes wait for auth initialization and redirect to `/login` when there is no user.
- The shared API client adds the access token as a bearer token. For a protected API request that receives HTTP 401, it makes one refresh attempt through `POST /procurement/auth/refresh` using the stored refresh token, then retries the original request once. Concurrent failed requests share a single refresh operation.
- If refresh fails, the API client removes the local access token, refresh token, user, and active premise, then sends the browser to `/login?expired=1`. The login page displays “Your session has expired. Please sign in again.”
- Sign-out sends `POST /procurement/auth/logout` with the refresh token on a best-effort basis, clears local session state immediately, and routes to `/login`.

## Storage and configuration

The buyer session is held in browser `localStorage` under these keys:

| Key | Value |
| --- | --- |
| `pp_access_token` | Access token used for authenticated API requests |
| `pp_refresh_token` | Refresh token used to obtain a new access token |
| `pp_user` | Cached procurement user profile and permissions |
| `pp_active_premise` | Currently selected premise |

The API origin is read from `NEXT_PUBLIC_API_BASE_URL` at build time. The frontend unwraps the API's `{ error, data }` response format; API errors are displayed using the returned error message when available.

## Code locations

- [Login page](../src/app/login/page.tsx): identifier and OTP screens, challenge/verify requests, validation and resend behavior.
- [Auth provider](../src/lib/auth.tsx): session restore, sign-in/sign-out, user and active-premise state.
- [API client](../src/lib/api.ts): bearer-token injection, refresh/retry, and expired-session handling.
- [Protected app layout](../src/app/%28app%29/layout.tsx): waits for auth initialization and redirects signed-out users.
- [Root layout](../src/app/layout.tsx): mounts the auth provider around the application.
