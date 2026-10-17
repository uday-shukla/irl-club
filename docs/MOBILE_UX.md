# Mobile product and authentication guide

The original IRL Club dark palette, editorial typography and photographs remain the visual identity. Phones are designed as the primary product: contained forms and sheets, deliberate touch targets, a simple Profile hub, image-led discovery and a compact hosting menu. Desktop retains spacious layouts and its host sidebar. Real-device acceptance remains a release gate; a browser viewport is not a physical keyboard or installed PWA.

## Public browsing and navigation

Visitors can open Home, Discover, intentionally public Moments and available Circles without signing in. Header **Log in** and **Join IRL / Create account** stay visible on public product pages. On phones, bottom navigation provides Discover, Saved, My Moments, available Circles and Profile. Circles is omitted when disabled or no actual public Circle exists, rather than displaying a dead tab. Direct private URLs show a branded invitation with both Auth options and Keep exploring.

Navigation uses 44px or larger important tap targets, safe-area padding and clear active states. The bottom bar and detail sticky action withdraw when a focused mobile input shrinks the visual viewport substantially. The viewport observer also bounds sheet height; scrollable fields and submit actions stay within the visible region. Physical Safari/Chrome behavior must still be tested on devices.

Discover uses scannable photography cards with date/time, approximate area, duration, price, availability, save and join. Quick actions remain deterministic: today, shared interests and a rotating deterministic Surprise Me. The mobile city selector is in the Discover introduction. Category chips scroll horizontally inside the available width. Filters use a draft: **Show Moments** applies them to the URL; Back/Close discards unapplied edits. Empty/loading/error states explain the next useful action.

## Authentication keeps the intended plan

| Action | Visitor flow | After verified authentication |
| --- | --- | --- |
| Log in / Join IRL | Shared form opens over the current public page | Login returns to that page; signup can offer optional private Profile setup |
| Save | Moment context stays visible in the Auth sheet | The identified plan is saved once through the real server action |
| Join / Request to Join | Auth opens from that Moment | Returns to the same Moment and opens its questions/consent dialog; the member explicitly submits registration |
| Join Circle | Auth preserves the public Circle identifier | Membership is requested once with current SQL authorization |
| Saved / My Moments / Profile / Notifications / Connections | Contextual invitation or branded direct-route gate | The chosen member route opens under the current scoped identity |

Join shows Create your account with name, email, password and confirmation, without the Google button/divider. Login retains Continue with Google and its existing password form. New/reset passwords use 10–64 characters; mismatches are shown inline before a provider request. Password visibility controls never submit the form. Inputs use suitable autocomplete, email input mode, 16px mobile text and visible focus/error states. Genuine Supabase Auth handles signup/login, Google OAuth/PKCE, verification, resend, recovery and logout. The client has no fake production identity or role override.

Signup without a session changes the form to a clear inbox receipt, preserving the email and public plan context. Resend uses Supabase's actual resend API and starts a 60-second client cooldown only after an acknowledged request. Known existing confirmed signup responses show a dedicated login/password-recovery panel; new or unconfirmed responses keep verification instructions. A provider response does not prove email delivery. `/auth/verify` lets someone request a fresh verification link. Expired/cancelled callback errors offer login and new verification/recovery actions. Recovery requires an actual session and confirmation before updating the password.

The safe on-site return path and public action UUID are stored as a UI intent in sessionStorage for at most 30 minutes. They contain no answers, password, date of birth or permissions and confer no backend rights. Cancelling the contextual Auth sheet or successfully logging out clears the intent. Login waits for the matching verified identity and scoped bootstrap before continuing an action. If the Moment is gone or the server denies the action, the user sees an honest error.

PKCE email/Google return must occur in the initiating browser to recover its verifier and context. A new tab in the same browser profile/origin can share the verifier; normal and Incognito profiles or a different device cannot. Optional onboarding does not create a booking. If joining needs a name or an age-restricted Moment needs a birthday, **Open private profile** keeps a Continue joining path after a successful profile save. DOB is never shown to public participants.

## Profile, updates and photography

Profile groups actual Saved/My Moments/Circles/Connections/Club updates links with current counts, then private account settings, Club code, Privacy, Host workspace when authorized, and an obvious **Log out** row. Empty pilot areas are omitted or explained. Avatar editing is optional and disclosed separately; birthday, area, email and answers remain private. Logout waits for the real SDK response; a failed logout does not claim success. Private cached state is cleared on identity changes.

**Club updates** shows only the signed-in member's persistent in-app notices with unread state and real timestamps. Mark all read is a server action, with loading/error feedback. Notification paths are validated as on-site URLs. There is no email marketing, push delivery, messaging or social feed.

Moment photos have horizontally scrollable thumbnails and a full-screen viewer with alt descriptions, a counter, generous previous/next/dot controls, horizontal gestures and keyboard arrows. Back/Close returns to the Moment. Image delivery uses the authorized POST media gateway and temporary browser object URLs, with optimized client uploads; the gallery does not widen permissions.

## Sheets, Back and host forms

Radix provides modal focus trapping. Shared Dialog/Sheet wrappers restore the opener when it still exists. Controlled overlays register a committed same-URL router entry, so Back closes the top sheet first. Close/save removes only its own current entry; applying filters or choosing a host section can replace it without undoing the new route. An editor's unsaved-change warning uses its existing router blocker, with explicit Stay/Leave choices, instead of adding a competing overlay entry.

On phones, **Host workspace → Open workspace menu** replaces a cramped desktop menu with a contained sheet of permitted areas. Important controls are comfortably tappable; settings chips scroll within their width and forms use large inputs. Desktop retains the sidebar and efficient two-column editors. Page gates are guidance; SQL permissions authorize every actual operation. Users cannot host their own Moments in V1.

## Evidence and remaining acceptance

The browser suite covers public/Auth/member/host layouts, contextual login/signup/verification/resend/recovery/Google callback simulations, explicit registration, persistent notifications, logout/reload, Back/Close/focus, keyboard viewport shrink, draft filter application, gallery keyboard/gesture behavior and reduced motion/axe. Tests use genuine PostgreSQL migrations/RLS but synthetic Auth/mail/provider transport, not a configured live service.

Before invitations, record real iOS Safari/Android Chrome keyboard and landscape behavior, safe areas, installed-PWA Back/update/offline, a real screen reader, slower networks and measured deployment performance. Run genuine Supabase/Google/SMTP/Storage acceptance and independent last-seat joins/approvals. See [TESTING.md](../TESTING.md) and [LAUNCH_CHECKLIST.md](../LAUNCH_CHECKLIST.md).
