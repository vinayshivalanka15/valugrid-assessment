# Permission matrix

Role checks run on the backend. Client visibility is convenience only.

| Capability | Administrator | Manager | Sales representative |
| --- | --- | --- | --- |
| View released project/unit inventory | Yes | Yes | Yes |
| View unreleased inventory | Yes | No | No |
| Create/edit projects, towers, phases and units | Yes | No | No |
| Release a phase/open or block a unit | Yes | No | No |
| Hold an available unit | Yes | No | Yes |
| Release a hold | Any | No | Own hold |
| Generate a cost sheet | Yes | No | Yes |
| Create a booking | Yes | No | Yes |
| View bookings | All | All | Own bookings |
| Cancel booked inventory | Yes | No | No |
| Configure pricing and charges | Yes | No | No |
| Request a discount | Yes | No | Yes |
| Review discount requests | Yes | Within policy | No |
| View revenue reports | Yes | Yes | No |
| List/change/delete users | Yes | No | No |

Managers cannot place holds or book. Administrators cannot downgrade their own
role or delete their own account through user management. Removing a user with
dependent data is rejected by restrictive foreign keys.

Authentication is email/password with bcrypt and a two-hour JWT. Logout revokes
the token in the running process and clears the browser session. The JWT key and
revocation list are in memory; restarting the API invalidates all tokens. There
is no external API-key role matrix or webhooks yet.
