# Refund Request and Refund are separate lifecycles

A student's ask for their money back (a **Refund Request**: Requested → Approved | Declined) is modelled separately from the money actually moving (a **Refund**: Processing → Issued | Failed), and a Refund only exists once its Refund Request is Approved. We split them because a Reviewer's decision and a payment processor's outcome are different events with different actors, timings and failure modes. Folding them into one status (for example Requested → Approved → Refunded) blurs "we said no" with "the bank said no", which is the kind of confusion that led to the "Pending Chargeback" and "Reversal" wording this replaces.

## Considered Options

- **One status running from request to payout** (Requested → Approved → Refunded | Declined). Simpler to store, and briefly agreed on, but it has no place for a payout that fails after approval, and it forces "Declined" to mean either a Reviewer's no or a processor rejection.
- **Treat Approved as "money sent"** and leave bank delays out of the model. Rejected because a payout can still fail after approval, and the student needs to see the difference.

## Consequences

- Access to the course ends at **Approved**, not at **Issued**. A Refund that is still Processing or has Failed does not give access back.
- How a Failed Refund is retried (a new Refund, or the same one going back to Processing) is deliberately left open until a payment processor is integrated.
