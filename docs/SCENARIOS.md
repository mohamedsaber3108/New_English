# Scenario schema and engine (FEA-12, rows 53a and 53b)

The six practice scenes are data: `server/scenarios/data.js`, in the schema of `server/scenarios/schema.js`, run by
`server/scenarios/engine.js`. Default taken, owner may change: English owns its own scenario engine; no code is shared
with another project.

It is **off by default**. `SCENARIO_ENGINE=true` turns it on:

- `/api/simulation`: guided turns (no live AI, AI switched off, daily cap reached, or an AI error) come from the scene
  data: the reply is the scene's line for that turn (`reply`, `replyAr`), with the facts it cites (`facts`), the hint
  by the hint policy (`hint`, `hintAr`) and the scene evaluation (`evaluation`). A live turn gets the scene's fact
  list in its prompt and must state no other fact; it also returns the evaluation.
- `/api/report`: the old report plus `evaluation`, the scene `rubric` and the `objective` (English and Arabic).
- `/api/health` says `scenarioEngine: true`, and the Practice page then lists the six scenes under "Simulations" /
  «المحاكاة», with the line "Pick a scene. The partner keeps to the facts of the scene." / «اختر مشهدًا. يلتزم الشريك
  بحقائق المشهد.» (the Arabic in `lang="ar" dir="rtl"`); a scene opens the simulation.
- The live prompt has one situation line: with the engine on, the scene's twist line (`eventTurn`, default 2; the
  café uses turn 1, "no more tea"); without it, the app's event text. Tested in `tests/e2e/practice-simulation.e2e.mjs`.

Without the flag both routes, the health answer and the Practice page are exactly as before, except the investor
scene's word list (new B2 words: market, revenue, growth, traction, in `client/src/data.js`). `simulationTurn` and
`reportSession` in `server/engine.js` hold no word of their own; they read the scene's words from that list, so with
the flag off the investor scene's target words (in the live prompt and the report's `targetWords`) are the new ones. The app sends
the new reply both as the last turn and as `text`; the server counts it once.

## The core rule: no invented facts

The partner states only the facts listed in the scene. Every partner line names the facts it states; `validateScenario()`
refuses a line that holds a number no cited fact holds, in English or in Arabic, and a fact that no line uses. The
guided engine says only scene lines (events in order, then follow-ups), so it cannot add a fact. For the live AI
`allowedFacts()` gives the prompt the scene's fact list, the situation to introduce is the scene's own event line, and
the prompt says: "Do not state any other time, price, number, name, place or rule; if the learner asks for one you do
not have, say you will check." A live model can still break a prompt rule; the guided engine cannot.

What the check does not cover: it compares digits only (0-9, and Arabic-Indic ٠-٩ and ۰-۹, which count as the same
numbers). Number words ("two weeks", «أسبوعين», "one bag") and facts that are not numbers (names, places, reasons,
what is on the menu) are not machine-checked: they rely on review of the scene data, which is why every line names
the facts it states. The facts are our own scene
details for practice; they describe no real airline, hotel or company.

## Schema

| Field | What |
|---|---|
| `id`, `level` | as in the app's list (`client/src/data.js`); a test keeps them in step |
| `title`, `place`, `objective` | English and Arabic |
| `roles` | `learner` and `partner`, English and Arabic |
| `vocabulary` | target words, each with an Arabic gloss |
| `grammar` | the learner model's error pattern ids the scene practises |
| `facts` | the only facts the partner may state (`id`, English, Arabic) |
| `events` | the partner's lines by learner turn (turn 0 is the opening), each citing its facts |
| `followUps` | lines after the last event; they state no fact |
| `eventTurn` | optional: the turn of the scene's twist (default 2), used as the live prompt's situation line |
| `success` | rules that all must hold: `usesWords` (min different target words), `asksQuestion` (min questions), `minTurns`, `longAnswer` (one answer of min words) |
| `failure` | `maxTurnsWithoutSuccess` (n turns), `noTargetWords` (no target word after n turns) |
| `hintPolicy` | the hint (English and Arabic), from turn `afterTurns`, at most `maxHints` times, never once the scene is won |
| `rubric` | criteria ids: task, vocabulary, interaction, clarity (English and Arabic) |

Each scene has a fixed success transcript and a fixed failure transcript in `tests/scenarios.test.mjs`. The success
and failure numbers are a default taken, owner may change.

## The six scenes (English and Arabic, for the judges)

### The airport (airport, A2)

| Part | English | Arabic |
|---|---|---|
| title | The airport | في المطار |
| place | Terminal 2 · Check-in desk | المبنى 2 · مكتب تسجيل الوصول |
| objective | Get your boarding pass and find your gate. | احصل على بطاقة الصعود واعرف بوابتك. |
| learner | Passenger | المسافر |
| partner | Airline agent | موظف شركة الطيران |
| word | boarding pass | بطاقة الصعود إلى الطائرة |
| word | luggage | الأمتعة |
| word | gate | البوابة |
| word | delayed | متأخر |
| fact bags | You can check in one bag. | يمكنك تسجيل حقيبة واحدة. |
| fact delay | The flight is delayed by 45 minutes. | الرحلة متأخرة 45 دقيقة. |
| fact gate | Boarding is at gate 12. | الصعود إلى الطائرة من البوابة 12. |
| turn 0 | Good morning! May I see your passport and ticket, please? | صباح الخير! هل يمكنني رؤية جواز سفرك وتذكرتك، من فضلك؟ |
| turn 1 (bags) | Thank you. You can check in one bag. How many bags do you have? | شكرًا. يمكنك تسجيل حقيبة واحدة. كم حقيبة معك؟ |
| turn 2 (delay) | I am sorry, your flight is delayed by 45 minutes. | عذرًا، رحلتك متأخرة 45 دقيقة. |
| turn 3 (gate) | Here is your boarding pass. Boarding is at gate 12. | تفضل بطاقة الصعود. الصعود إلى الطائرة من البوابة 12. |
| follow-up | Is there anything else I can help you with? | هل هناك شيء آخر يمكنني مساعدتك فيه؟ |
| hint | Try: “Here is my passport. I have one bag.” | جرّب: «تفضل جواز سفري. معي حقيبة واحدة.» |

Success: usesWords 2, asksQuestion 1, minTurns 3. Failure: maxTurnsWithoutSuccess 8, noTargetWords 4. Grammar: prepositions, verb-tense. Rubric: task, vocabulary, interaction.

### At the café (cafe, A1)

| Part | English | Arabic |
|---|---|---|
| title | At the café | في المقهى |
| place | The little corner café | المقهى الصغير عند الزاوية |
| objective | Order a drink and check the price. | اطلب مشروبًا واسأل عن السعر. |
| learner | Customer | الزبون |
| partner | Barista | موظف المقهى |
| word | order | يطلب |
| word | small | صغير |
| word | please | من فضلك |
| word | how much | بكم |
| fact no-tea | There is no more tea today. | نفد الشاي اليوم. |
| fact menu | There is coffee, juice and water. | لدينا قهوة وعصير وماء. |
| fact price | A small coffee costs 30 Egyptian pounds. | القهوة الصغيرة بـ 30 جنيهًا مصريًا. |
| turn 0 | Hi there! What would you like to order today? | أهلًا! ماذا تحب أن تطلب اليوم؟ |
| turn 1 (no-tea, menu) | Sorry, there is no more tea today. We have coffee, juice and water. | عذرًا، نفد الشاي اليوم. لدينا قهوة وعصير وماء. |
| turn 2 (price) | Sure. A small coffee costs 30 Egyptian pounds. | بالتأكيد. القهوة الصغيرة بـ 30 جنيهًا مصريًا. |
| follow-up | Would you like anything else? | هل تريد شيئًا آخر؟ |
| hint | Try: “I would like a small coffee, please.” | جرّب: «أريد قهوة صغيرة، من فضلك.» |

Success: usesWords 2, asksQuestion 1, minTurns 2. Failure: maxTurnsWithoutSuccess 6, noTargetWords 3. Grammar: articles, word-order. Rubric: task, vocabulary, interaction.

### The interview (interview, B1)

| Part | English | Arabic |
|---|---|---|
| title | The interview | المقابلة |
| place | A bright meeting room | غرفة اجتماعات مضيئة |
| objective | Explain your experience with one concrete example. | اشرح خبرتك بمثال واحد محدد. |
| learner | Candidate | المرشّح |
| partner | Interviewer | القائم بالمقابلة |
| word | experience | خبرة |
| word | project | مشروع |
| word | challenge | تحدٍّ |
| word | result | نتيجة |
| fact job | The job is for a project coordinator. | الوظيفة لمنصب منسق مشاريع. |
| turn 0 | Welcome! Could you tell me about yourself and one project you are proud of? | أهلًا بك! هل يمكنك أن تحدثني عن نفسك وعن مشروع تفخر به؟ |
| turn 1 | Thank you. What was your role in that project? | شكرًا. ما كان دورك في ذلك المشروع؟ |
| turn 2 | How did you handle a difficult deadline? | كيف تعاملت مع موعد نهائي صعب؟ |
| turn 3 (job) | This job is for a project coordinator. Do you have any questions for us? | هذه الوظيفة لمنصب منسق مشاريع. هل لديك أي أسئلة لنا؟ |
| follow-up | Could you give me one more example? | هل يمكنك أن تعطيني مثالًا آخر؟ |
| hint | Try: “I worked on… My role was… The result was…” | جرّب: «عملت على... كان دوري... وكانت النتيجة...» |

Success: usesWords 2, longAnswer 12, minTurns 3. Failure: maxTurnsWithoutSuccess 8, noTargetWords 4. Grammar: verb-tense, subject-verb-agreement. Rubric: task, vocabulary, clarity.

### Pitch your idea (investor, B2)

| Part | English | Arabic |
|---|---|---|
| title | Pitch your idea | اعرض فكرتك |
| place | Founders’ meeting room | غرفة اجتماعات المؤسسين |
| objective | Deliver a clear 60-second pitch and answer a challenge. | قدّم عرضًا واضحًا في 60 ثانية وأجب عن سؤال صعب. |
| learner | Founder | المؤسس |
| partner | Investor | المستثمر |
| word | market | السوق |
| word | revenue | الإيرادات |
| word | growth | النمو |
| word | traction | دليل على إقبال العملاء |
| fact one-minute | The founder has one minute. | لدى المؤسس دقيقة واحدة. |
| turn 0 (one-minute) | You have one minute. What problem are you solving, and for whom? | لديك دقيقة واحدة. ما المشكلة التي تحلها، ولمن؟ |
| turn 1 | How does your solution work? | كيف يعمل الحل الذي تقدمه؟ |
| turn 2 | What evidence shows customers need this? | ما الدليل على أن العملاء يحتاجون إلى هذا؟ |
| turn 3 | Thank you. What would you do with the investment? | شكرًا. ماذا ستفعل بالاستثمار؟ |
| follow-up | Can you make that more specific? | هل يمكنك أن توضح ذلك أكثر؟ |
| hint | Try: “We help [customer] solve [problem] by [solution].” | جرّب: «نساعد [العميل] على حل [المشكلة] عن طريق [الحل].» |

Success: usesWords 3, longAnswer 15, minTurns 3. Failure: maxTurnsWithoutSuccess 8, noTargetWords 4. Grammar: articles, word-order. Rubric: task, vocabulary, clarity.

### Hotel check-in (hotel, A2)

| Part | English | Arabic |
|---|---|---|
| title | Hotel check-in | تسجيل الوصول في الفندق |
| place | Hotel reception | استقبال الفندق |
| objective | Find your reservation and request a suitable room. | اعثر على حجزك واطلب غرفة مناسبة. |
| learner | Guest | النزيل |
| partner | Receptionist | موظف الاستقبال |
| word | reservation | حجز |
| word | booking | حجز مسبق |
| word | room | غرفة |
| word | available | متاح |
| fact not-ready | The room will be ready in one hour. | ستكون الغرفة جاهزة بعد ساعة. |
| fact bags | Guests can leave their bags at reception. | يمكن للنزلاء ترك حقائبهم في الاستقبال. |
| turn 0 | Good evening. Do you have a reservation with us? | مساء الخير. هل لديك حجز لدينا؟ |
| turn 1 | Thank you. Let me check your booking. | شكرًا. دعني أتحقق من حجزك. |
| turn 2 (not-ready) | I am sorry, the room is not ready yet. It will be ready in one hour. | عذرًا، الغرفة ليست جاهزة بعد. ستكون جاهزة بعد ساعة. |
| turn 3 (bags) | You can leave your bags at reception. | يمكنك ترك حقائبك في الاستقبال. |
| follow-up | Is there anything else you need? | هل تحتاج إلى أي شيء آخر؟ |
| hint | Try: “Yes, I booked a room for two nights.” | جرّب: «نعم، حجزت غرفة لليلتين.» |

Success: usesWords 2, asksQuestion 1, minTurns 3. Failure: maxTurnsWithoutSuccess 8, noTargetWords 4. Grammar: prepositions, articles. Rubric: task, vocabulary, interaction.

### Freelancer & client (client, B1)

| Part | English | Arabic |
|---|---|---|
| title | Freelancer & client | المستقل والعميل |
| place | Project kickoff call | مكالمة بدء المشروع |
| objective | Ask two clarifying questions and agree on a next step. | اطرح سؤالين للتوضيح واتفق على الخطوة التالية. |
| learner | Freelancer | المستقل |
| partner | Client | العميل |
| word | brief | وصف المهمة |
| word | deadline | الموعد النهائي |
| word | scope | نطاق العمل |
| word | deliverable | ما سيتم تسليمه |
| fact page | The client needs a new landing page. | يحتاج العميل إلى صفحة هبوط جديدة. |
| fact goal | The main goal of the page is more sign-ups. | الهدف الرئيسي من الصفحة زيادة التسجيلات. |
| fact deadline | The new deadline is in two weeks. | الموعد النهائي الجديد بعد أسبوعين. |
| turn 0 (page) | Thanks for joining. We need a new landing page. Where should we start? | شكرًا لانضمامك. نحتاج إلى صفحة هبوط جديدة. من أين نبدأ؟ |
| turn 1 (goal) | Good question. The main goal is more sign-ups. | سؤال جيد. الهدف الرئيسي زيادة التسجيلات. |
| turn 2 (deadline) | We need to move the deadline: it is now in two weeks. | نحتاج إلى تغيير الموعد النهائي: أصبح بعد أسبوعين. |
| turn 3 | What can you deliver by then? | ماذا يمكنك أن تسلّم بحلول ذلك الوقت؟ |
| follow-up | What do you suggest as the next step? | ماذا تقترح كخطوة تالية؟ |
| hint | Try: “What is the main goal, and when do you need the first draft?” | جرّب: «ما الهدف الرئيسي، ومتى تحتاج إلى المسودة الأولى؟» |

Success: asksQuestion 2, usesWords 2, minTurns 3. Failure: maxTurnsWithoutSuccess 8, noTargetWords 4. Grammar: verb-tense, prepositions. Rubric: task, interaction, clarity.

### Rubric

| Criterion | English | Arabic |
|---|---|---|
| task | Reached the goal of the scene | حَقَّقَ هدفَ المشهدِ |
| vocabulary | Used the target words | اِسْتَخْدَمَ الكلماتِ المستهدفةَ |
| interaction | Asked and answered questions | طَرَحَ الأسئلةَ وأجابَ عنها |
| clarity | Gave clear, complete answers | قَدَّمَ إجاباتٍ واضحةً وكاملةً |

## Not done here

- The learner screen shows the English reply only; `replyAr`, `hintAr` and the evaluation are in the API for a later
  screen change.
- No check of live AI replies against the facts after they are written (the prompt rule only).
