# Ask SuRaksha: the assistant

A question box on every screen of the prototype ("Ask SuRaksha", bottom right, or Ctrl/Cmd + K, "Ask"). It answers questions about SuRaksha Mesh from a fixed list of checked answers. There is no AI model and nothing is generated: every answer is written down in [app/src/assistant/knowledge.ts](../app/src/assistant/knowledge.ts), with figures from MoRTH, the engine's own constants and the project docs, and business numbers labelled as a model. It runs entirely in the browser, so it behaves the same on the deployed link as locally.

## How it decides

1. **Words become concepts.** "Potholes", "craters" and "a hole in the road" all become `pothole`; "warned", "alerts" and "notify" become `warn`. Common phrases ("two-wheeler", "stopping distance", "number plate"), plurals and endings, and one- or two-letter typos of known words are handled. Words it has never seen stay as they are and count against a match. See [text.ts](../app/src/assistant/text.ts).
2. **Each listed question is scored** ([match.ts](../app/src/assistant/match.ts)):
   - it is only considered if the question contains every concept the entry requires (asking about "maruti" and "price" does not qualify for an answer about mileage, and a bare "why?" qualifies for nothing);
   - **coverage:** how much of your question the entry accounts for (rare words weigh more, unknown words weigh most) mixed with how many of the entry's key concepts you named;
   - **examples:** overlap with the entry's own wording and the other ways people ask it;
   - **patterns:** a few unmistakable wordings add a bonus.
3. **Then it decides, and never guesses:**
   - **Answer** when the best score is at least 0.68 and at least 0.10 ahead of the next. The reply says which listed question it matched ("Matched to: …") and its source.
   - **Clarify** when the best is between 0.45 and 0.68, or two answers are too close: "I’m not sure which question you mean, so I won’t guess", with the closest listed questions to pick from.
   - **Don’t know** otherwise: "I don’t know the answer to that", and a link to the list below.
4. **Greetings and "who are you"** get fixed replies. Three questions read the live demo (what is on your route now, which scenario is playing, how many hazards are confirmed), from the same store every screen uses.

Tests in [assistant.test.ts](../app/src/assistant/assistant.test.ts) check that every listed question answers itself, that about 70 questions asked in other words reach the right answer, and that more than 40 off-topic or near-miss questions ("what is the price of a Maruti Swift", "will it rain tomorrow", "how many potholes are there in Delhi", "what is a pothole") are never answered.

## Adding an answer

Add an entry to `FACTS` in knowledge.ts: the question as people should see it, other ways of asking it, its key concepts, what it requires, the answer and its source. Then add the question to the list below; a test fails if any listed question is missing here. Run `npm test` and check the new wordings land where you expect.

## Every question it can answer

### About the project

- What is SuRaksha Mesh?
- What problem does it solve?
- How many people die on Indian roads?
- Who does it help?
- Why don’t existing solutions solve this?

### How it works

- How does it work?

### Safety logic

- How does it decide a hazard is real?
- How is the confidence calculated?
- How much is each source trusted?
- How long does a hazard stay on the map?
- How do you avoid false alarms?
- How do you warn about someone hidden behind a bus?
- How do you locate a pothole?
- Who gets warned, and when?
- How is stopping distance worked out?
- How does a hazard get cleared?
- What if nobody reports a hazard?
- How do you predict waterlogging?

### Features

- How does the driver monitor work?
- What does Dashcam AI do?
- What screens are in the prototype?
- What can the in-dash screen do?
- Which scenarios can I try?
- How do I report a hazard?
- What does the city operations console do?
- Can it pick a safer route?

### Data, privacy and vehicles

- How does data move between different car brands?
- How is data sent between vehicles?
- Does it work for two-wheelers?
- Does it need new hardware?
- What about privacy?
- What stops fake or spam reports?
- How much data does it use?
- What is the tech stack?
- What is real and what is simulated?
- How do you know the engine works?

### Feasibility and business

- How does it make money?
- Why Maruti Suzuki?
- How many connected cars are needed?
- Is it feasible to deploy?
- What impact can it have?

### Right now in the demo

- What is on my route right now?
- Which scenario is playing?
- How many hazards are confirmed right now?

### Team and links

- Who built it?
- Where can I try it or see the code?
- What is next for the project?
- What can I ask you?
