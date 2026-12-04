# Pronunciation lab v1 (FEA-13)

`client/src/PronunciationLab.jsx` with the lesson and text in `client/src/pronunciationLab.js`. One lesson (the "th"
sounds, four sentences of our own wording): listen at normal or slow speed, record yourself, see the waveform of the
recording, play it back next to the sentence, and, if you choose, let the browser's speech recognition list the
words it heard.

## Rules

- **Off by default.** `VITE_PRONUNCIATION_LAB=true` at build time turns it on. A server flag would need
  `/api/health` in `server/index.js`, which was frozen for row 53.
- **No score number.** The lab shows no percentage, grade, count or other number, until human-rated calibration
  exists. Speech recognition gives two word lists ("heard" and "try again") and says it is a rough guide, not a mark.
  Tests check the text, the component and the page in the browser for digits and % signs.
- **No paid speech service.** The sentence is read by the browser's own voice (`speechSynthesis`); recording uses
  the browser microphone (`MediaRecorder`); the waveform is drawn from the recording on the device. No server call,
  no AI, no cost.
- **Privacy.** The recording stays on the device: it is not uploaded or stored. Speech recognition
  (`SpeechRecognition`, where the browser has it) starts only after the notice and a press on its button, because in
  Chrome it sends the voice to Google's speech service (other browsers may use their maker's service). A running
  recognition is stopped (`abort()`) when the sentence changes or the lab closes.
- **Build.** The lab is a lazy import gated on the string `VITE_PRONUNCIATION_LAB === 'true'` in `main.jsx`, so a
  build without the flag ships none of it (tested: no output file holds `pron-lab` or «مختبر النطق»).
- **Microphone refused** (`NotAllowedError`): a message that says how to allow it in the browser settings; **no
  microphone or a busy one** (any other error): a plain message. Both in English and Arabic; the Record button stays
  on for a retry, and listening at both speeds still works. Record and Stop are one toggle button, so keyboard focus
  stays on it. "Next sentence" stops a running recording and drops the take.
- **Speech recognition errors:** a refused permission or no network shows "not available"; no speech shows "did not
  catch the words". The button is off while the browser listens. Numbers the browser writes as digits ("3 tickets")
  compare as words ("three").
- Default taken, owner may change: slow speed 0.6, at most 8 seconds per recording, the lesson sentences.

## Where it shows

With `VITE_PRONUNCIATION_LAB=true` the lab sits next to the existing Pronunciation page (one line in
`client/src/main.jsx`); the old page stays as it is (its % score is logged for the owner). Without the flag the page
is unchanged. `tests/e2e/pronunciation-lab.e2e.mjs` checks the lab on its own test page (fake microphone, stubbed
speech) and in the app built with and without the flag.

## Learner-facing text (English and Arabic, for the judges)

32 rows.

| Key | English | Arabic |
|---|---|---|
| title | Pronunciation lab | مختبر النطق |
| intro | Listen, record yourself, and compare. This lab gives no score: listen to the difference and try again. | استمع، وسجّل صوتك، ثم قارن. لا يعطي هذا المختبر درجة: استمع إلى الفرق وحاول مرة أخرى. |
| steps.0 | Listen to the sentence. Use slow speed to hear each sound. | استمع إلى الجملة. استخدم السرعة البطيئة لتسمع كل صوت. |
| steps.1 | Record yourself saying it. | سجّل صوتك وأنت تقولها. |
| steps.2 | Play your recording, then the sentence again, and compare. | شغّل تسجيلك، ثم الجملة مرة أخرى، وقارن بينهما. |
| listen | Listen | استمع |
| listenSlow | Listen slowly | استمع ببطء |
| record | Record | سجّل |
| stop | Stop | أوقف |
| playMine | Play my recording | شغّل تسجيلي |
| next | Next sentence | الجملة التالية |
| waveform | The shape of your recording | شكل تسجيلك |
| noVoice | This browser cannot read the sentence aloud. Read it yourself, slowly. | لا يستطيع هذا المتصفح قراءة الجملة بصوت عالٍ. اقرأها أنت ببطء. |
| micDenied | The microphone is blocked for this site, so recording is not possible. Allow it in your browser settings and try again, or keep listening at normal or slow speed and repeat the sentence aloud. | تم منع الميكروفون لهذا الموقع، لذلك لا يمكن التسجيل. يمكنك السماح به من إعدادات المتصفح ثم المحاولة مرة أخرى، أو الاستمرار بالاستماع بالسرعة العادية أو البطيئة وترديد الجملة بصوت عالٍ. |
| micBusy | No microphone was found, or it is busy. Check it and try again, or keep listening and repeat the sentence aloud. | لم يُعثر على ميكروفون، أو أنه مشغول. تحقّق منه وحاول مرة أخرى، أو استمر بالاستماع وردّد الجملة بصوت عالٍ. |
| micUnavailable | This browser cannot record. You can still listen and repeat aloud. | لا يستطيع هذا المتصفح التسجيل. ما زال بإمكانك الاستماع والترديد بصوت عالٍ. |
| privacy | Your recording stays on this device. It is not uploaded or saved. | يبقى تسجيلك على هذا الجهاز، ولا يُرفع ولا يُحفظ. |
| recognitionNotice | Optional: your browser can try to write down what you said. In Chrome this sends your voice to Google’s speech service; other browsers may use their maker’s service. Nothing is sent unless you press the button below. | اختياري: يمكن لمتصفحك أن يحاول كتابة ما قلته. في Chrome يرسل ذلك صوتك إلى خدمة الكلام لدى Google، وقد تستخدم المتصفحات الأخرى خدمة شركتها. لا يُرسل شيء إلا إذا ضغطت الزر أدناه. |
| listening | Listening… say the sentence now. | جارٍ الاستماع… قل الجملة الآن. |
| recognitionStart | Try speech recognition | جرّب التعرّف على الكلام |
| recognitionUnavailable | Speech recognition is not available in this browser. | التعرّف على الكلام غير متاح في هذا المتصفح. |
| heard | Words the browser heard | كلمات سمعها المتصفح |
| tryAgain | Words to try again | كلمات تحاول نطقها مرة أخرى |
| allHeard | The browser heard every word. Listen once more and compare the sounds. | سمع المتصفح كل الكلمات. استمع مرة أخرى وقارن الأصوات. |
| noneHeard | The browser did not catch the words. Try again a little more slowly. | لم يلتقط المتصفح الكلمات. حاول مرة أخرى ببطء أكثر قليلًا. |
| disclaimer | Speech recognition is a rough guide and makes mistakes, especially with accents. It is not a mark. | التعرّف على الكلام دليل تقريبي ويخطئ، خاصة مع اللهجات المختلفة. وهو ليس تقييمًا. |
| lesson.title | The “th” sounds | صوتا «th» في الإنجليزية |
| lesson.focus | Put the tip of your tongue lightly between your teeth for “th”, and let the air pass. | ضع طرف لسانك بخفة بين أسنانك عند نطق «th»، واترك الهواء يمر. |
| sentence think | I think the train is late. (tip: “think” starts with soft air, not a “t”.) | تبدأ كلمة «think» بصوت يشبه «ث»، وليس «ت». |
| sentence three | Three tickets, please. (tip: Say “three”, not “tree”.) | قل «three» وليس «tree». |
| sentence weather | The weather is nice today. (tip: In “the” and “weather” the sound is voiced: your throat hums.) | في «the» و«weather» يشبه الصوت «ذ»: تشعر باهتزاز في حلقك. |
| sentence thank | Thank you for the help. (tip: Link “thank you” smoothly, without a stop.) | اربط «thank you» بسلاسة، دون توقف. |
