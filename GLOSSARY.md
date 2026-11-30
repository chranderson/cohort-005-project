# Course Platform

A platform where students buy and take video courses. This glossary pins down the language we use with students, in emails, on screen and in code.

## Language

### People

**Student**:
A person who buys or takes courses on the platform.
_Avoid_: Learner, customer, user

**Reviewer**:
The Admin who decides a Refund Request. Only Admins can be Reviewers.
_Avoid_: Approver, moderator, support

### Refunds

**Refund Request**:
A student's ask for their money back on one purchase, decided by a Reviewer. A purchase can have at most one, whatever its outcome.
_Avoid_: Pending chargeback, reversal request, cancel request

**Refund Reason**:
Why the student is asking for their money back, in their own words. Every Refund Request has one.
_Avoid_: Reason, note, comment

**Refund**:
The sending of money back to a student, which exists only once their Refund Request is Approved.
_Avoid_: Chargeback, reversal, cancellation, payout

**Refund Window**:
The 14 calendar days after a purchase, counting the whole of the 14th day, during which a Refund Request can be made.
_Avoid_: Cancel window, cancellation period

**Refund Eligibility**:
Whether a purchase currently meets every rule for a Refund Request: inside the Refund Window, under 2 hours watched, under half its lessons completed, not a claimed team seat, and no Refund Request ever made on it. A purchase is either eligible or ineligible.
_Avoid_: Cancellation offer, refundable

**Amount Paid**:
What the student actually paid for a purchase, after any discount.
_Avoid_: Price, list price

**Refund Amount**:
How much a Refund is for — always the Amount Paid on that purchase, never the course's current price.
_Avoid_: Refundable amount, reversal amount

### Refund Request states

A Refund Request is always in exactly one of these states:

**Requested**:
The student has asked and no Reviewer has decided yet.
_Avoid_: Pending, open, waiting

**Approved**:
A Reviewer has agreed to give the money back; a Refund now exists and the purchase no longer gives access to the course.
_Avoid_: Accepted, refunded, paid, done, resolved

**Declined**:
A Reviewer has turned the Refund Request down; no Refund exists and no money goes back.
_Avoid_: Rejected, denied, closed

**Decline Reason**:
The Reviewer's explanation, shown to the student, of why a Refund Request was Declined. Every Declined Refund Request has one.
_Avoid_: Rejection note, denial reason

### Refund states

A Refund is always in exactly one of these states:

**Processing**:
The money has been sent to the payment processor but has not been confirmed yet.
_Avoid_: Pending, in progress, sent

**Issued**:
The payment processor has confirmed the money went back, on a known date. The student's bank may take a few days to show it.
_Avoid_: Successful, completed, refunded, paid

**Failed**:
The payment processor rejected the Refund; no money moved.
_Avoid_: Declined, rejected, bounced
