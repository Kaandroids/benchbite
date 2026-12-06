# 0198. Give a message sent again the answer kept for it

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Try again and Ask again send a message again as a new one. When coach-chat had kept the first answer meanwhile, as after a stream that broke off in the background and was not found again within a minute (ADR 0196), the thread holds the question twice, its photos are sent and kept twice, the model is asked again at a cost, and Bite may speak of a card the app does not show (#829).

## Decision

- **The app names each message it sends** with a UUID of its own, `messageKey`, and sends a message again with the name it was first sent with. It is optional: builds that send none go on as before (ADR 0157).
- **The thread keeps the name with the question** in `coach_messages.message_key`, once per thread, and only on the user's messages.
- **A message sent again whose question is among the thread's latest messages, with a whole answer after it, gets that answer back** as events, its face, cards and text, then `done` with the answer's id, without the model, the access check or any cost. The app shows them as any answer.
- **An answer cut off at its length limit counts as whole**, as the app shows it as final with no Try again: it comes back with `done` saying `interrupted: 'cut'`, so the app marks it Cut off.
- **A question kept without an answer, or with one that stopped short otherwise (failed, refused or stopped), is asked again as before**, as a new question, which takes the name over from the kept one, so that its answer is found by the name the next time. A question saved with a name the thread took meanwhile, as by the request it was first sent with, is saved without it.
- **A voice message's answer comes back with what was said in it**, as written down, as the app shows it from the `transcript` event.

## Alternatives considered

- **Answering a question kept unanswered in place**, without a second question: the thread would hold it once, but the photos would have to come from storage or be left unsaved, the history would have to leave the kept question out, and a question with later messages after it would be answered at the thread's end. As before, it costs a second question in the rare case, which is what happens now.
- **Giving back an answer that failed, was refused or was stopped:** Try again asks for an answer; giving back the same broken one would leave the user where they were.
- **Asking again for an answer cut off at its length limit:** a new answer would likely be cut again, at a cost, where the app had shown the first as final.
- **A new event that tells the app to read the thread:** older builds would not know it, and the app would need a second way to show an answer.

## Consequences

- An answer kept after the app gave up on it reaches Try again at once, and the thread holds its question once.
- Bite's history read is the place the name is looked for: a message sent again after more than 20 messages is answered as a new one.
- A message's name is no secret: it only finds a message in a thread the user may read already.
