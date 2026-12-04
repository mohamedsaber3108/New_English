// FEA-13: pronunciation lab v1, one lesson. Listen at normal or slow speed (the browser's own voice), record yourself
// (the browser microphone; the recording stays on this device), see its waveform, play it back next to the target, and
// optionally let the browser's speech recognition say which words it heard. NO SCORE NUMBER is shown: no percentage,
// grade or count, until human-rated calibration exists. Behind VITE_PRONUNCIATION_LAB=true at build time.
// All learner-facing text is English and Arabic; the judges review it. See docs/PRONUNCIATION_LAB.md.
const T = (en, ar) => ({en, ar});
const deepFreeze = o => { Object.values(o).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); }); return Object.freeze(o); };

export const SLOW_RATE = 0.6;
export const NORMAL_RATE = 0.95;
export const MAX_RECORD_MS = 8000;

// One lesson: the "th" sounds and linking, in short travel and work sentences of our own wording.
export const LESSON = deepFreeze({
  id: 'th-sounds',
  title: T('The “th” sounds', 'صوتا «th» في الإنجليزية'),
  focus: T('Put the tip of your tongue lightly between your teeth for “th”, and let the air pass.', 'ضع طرف لسانك بخفة بين أسنانك عند نطق «th»، واترك الهواء يمر.'),
  targets: [
    {id: 'think', text: 'I think the train is late.', tip: T('“think” starts with soft air, not a “t”.', 'تبدأ كلمة «think» بصوت يشبه «ث»، وليس «ت».')},
    {id: 'three', text: 'Three tickets, please.', tip: T('Say “three”, not “tree”.', 'قل «three» وليس «tree».')},
    {id: 'weather', text: 'The weather is nice today.', tip: T('In “the” and “weather” the sound is voiced: your throat hums.', 'في «the» و«weather» يشبه الصوت «ذ»: تشعر باهتزاز في حلقك.')},
    {id: 'thank', text: 'Thank you for the help.', tip: T('Link “thank you” smoothly, without a stop.', 'اربط «thank you» بسلاسة، دون توقف.')},
  ],
});

export const TEXT = deepFreeze({
  title: T('Pronunciation lab', 'مختبر النطق'),
  intro: T('Listen, record yourself, and compare. This lab gives no score: listen to the difference and try again.', 'استمع، وسجّل صوتك، ثم قارن. لا يعطي هذا المختبر درجة: استمع إلى الفرق وحاول مرة أخرى.'),
  steps: [
    T('Listen to the sentence. Use slow speed to hear each sound.', 'استمع إلى الجملة. استخدم السرعة البطيئة لتسمع كل صوت.'),
    T('Record yourself saying it.', 'سجّل صوتك وأنت تقولها.'),
    T('Play your recording, then the sentence again, and compare.', 'شغّل تسجيلك، ثم الجملة مرة أخرى، وقارن بينهما.'),
  ],
  listen: T('Listen', 'استمع'),
  listenSlow: T('Listen slowly', 'استمع ببطء'),
  record: T('Record', 'سجّل'),
  stop: T('Stop', 'أوقف'),
  playMine: T('Play my recording', 'شغّل تسجيلي'),
  next: T('Next sentence', 'الجملة التالية'),
  waveform: T('The shape of your recording', 'شكل تسجيلك'),
  noVoice: T('This browser cannot read the sentence aloud. Read it yourself, slowly.', 'لا يستطيع هذا المتصفح قراءة الجملة بصوت عالٍ. اقرأها أنت ببطء.'),
  micDenied: T('The microphone is blocked for this site, so recording is not possible. Allow it in your browser settings and try again, or keep listening at normal or slow speed and repeat the sentence aloud.', 'تم منع الميكروفون لهذا الموقع، لذلك لا يمكن التسجيل. يمكنك السماح به من إعدادات المتصفح ثم المحاولة مرة أخرى، أو الاستمرار بالاستماع بالسرعة العادية أو البطيئة وترديد الجملة بصوت عالٍ.'),
  micBusy: T('No microphone was found, or it is busy. Check it and try again, or keep listening and repeat the sentence aloud.', 'لم يُعثر على ميكروفون، أو أنه مشغول. تحقّق منه وحاول مرة أخرى، أو استمر بالاستماع وردّد الجملة بصوت عالٍ.'),
  micUnavailable: T('This browser cannot record. You can still listen and repeat aloud.', 'لا يستطيع هذا المتصفح التسجيل. ما زال بإمكانك الاستماع والترديد بصوت عالٍ.'),
  privacy: T('Your recording stays on this device. It is not uploaded or saved.', 'يبقى تسجيلك على هذا الجهاز، ولا يُرفع ولا يُحفظ.'),
  recognitionNotice: T('Optional: your browser can try to write down what you said. In Chrome this sends your voice to Google’s speech service; other browsers may use their maker’s service. Nothing is sent unless you press the button below.', 'اختياري: يمكن لمتصفحك أن يحاول كتابة ما قلته. في Chrome يرسل ذلك صوتك إلى خدمة الكلام لدى Google، وقد تستخدم المتصفحات الأخرى خدمة شركتها. لا يُرسل شيء إلا إذا ضغطت الزر أدناه.'),
  listening: T('Listening… say the sentence now.', 'جارٍ الاستماع… قل الجملة الآن.'),
  recognitionStart: T('Try speech recognition', 'جرّب التعرّف على الكلام'),
  recognitionUnavailable: T('Speech recognition is not available in this browser.', 'التعرّف على الكلام غير متاح في هذا المتصفح.'),
  heard: T('Words the browser heard', 'كلمات سمعها المتصفح'),
  tryAgain: T('Words to try again', 'كلمات تحاول نطقها مرة أخرى'),
  allHeard: T('The browser heard every word. Listen once more and compare the sounds.', 'سمع المتصفح كل الكلمات. استمع مرة أخرى وقارن الأصوات.'),
  noneHeard: T('The browser did not catch the words. Try again a little more slowly.', 'لم يلتقط المتصفح الكلمات. حاول مرة أخرى ببطء أكثر قليلًا.'),
  disclaimer: T('Speech recognition is a rough guide and makes mistakes, especially with accents. It is not a mark.', 'التعرّف على الكلام دليل تقريبي ويخطئ، خاصة مع اللهجات المختلفة. وهو ليس تقييمًا.'),
});

// Speech recognition often writes small numbers as digits ("3 tickets"): they compare as words ("three").
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const spellNumbers = t => t.replace(/\b(10|[0-9])\b/g, d => NUMBER_WORDS[Number(d)]);
const words = t => spellNumbers(String(t || '').toLowerCase()).replace(/[’']/g, "'").replace(/[^a-z'\s]/g, ' ').split(/\s+/).filter(Boolean);
// Which target words the recognised text contains. Lists only, never a number or a share.
export function compareWords(target, heardText) {
  const heard = new Set(words(heardText));
  const list = [...new Set(words(target))];
  return {heard: list.filter(w => heard.has(w)), tryAgain: list.filter(w => !heard.has(w))};
}

export const labEnabled = env => env?.VITE_PRONUNCIATION_LAB === 'true';
