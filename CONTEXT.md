# Ritchie — domain language

Use these terms in specs, code, issues, and PRs.

| Term | Meaning |
|------|---------|
| **Platform owner** | The operator of Ritchie. Creates salon accounts, sets their permissions and subscription period, and sees everything. |
| **Salon** | A tenant: one business (salon or service center) using Ritchie. All salon data is scoped to it. |
| **Salon owner** | The person who logs into a salon's dashboard and controls that salon's assistant. Accounts are created by the platform owner; there is no self-signup. |
| **Customer** | A person messaging a salon on WhatsApp. Customers never log in to Ritchie. |
| **Assistant** | The AI that replies to customers on a salon's WhatsApp number, following that salon's instructions. |
| **Instructions** | What the salon owner gives the assistant: free text, structured settings, and uploaded files. |
| **Conversation** | The message thread between one customer and one salon. |
| **Handoff** | The assistant stops replying in a conversation so a human at the salon can take over. |
| **Subscription** | The period a salon may use Ritchie. When it ends, the assistant stops replying. |
| **Booking** | An appointment a customer holds at a salon for one service, at a start time. Made, moved, or cancelled by the assistant on WhatsApp; the salon owner can cancel it. |
| **Booking provider** | Where bookings live. Ritchie's own calendar first; an outside booking system can replace it. |
| **Reminder** | One WhatsApp message to a customer a set number of hours before their booking. Sent by Ritchie, not written by the assistant. |
