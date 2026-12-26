// Phase 3, step 3.4: guided writing for common work messages.
export const WORK_WRITING = Object.freeze([
  {id:'apology-email',title:'Apology email',titleAr:'إيميل اعتذار',situation:'A client is waiting after a late reply.',start:'Hi, I am sorry for the late reply.',check:['apology','reason','next step','polite close'],minWords:25},
  {id:'price-quote',title:'Price quote',titleAr:'عرض سعر',situation:'A client asks for a clear price and delivery date.',start:'Thank you for asking about this work.',check:['price','what is included','delivery date','next step'],minWords:30},
  {id:'complaint-reply',title:'Reply to a complaint',titleAr:'الرد على شكوى',situation:'A customer says the service did not meet expectations.',start:'Thank you for telling us about the problem.',check:['acknowledge','specific action','time','polite close'],minWords:35},
  {id:'ask-for-leave',title:'Ask for leave',titleAr:'طلب إجازة',situation:'You need two days away from work.',start:'I would like to ask for two days of leave.',check:['dates','reason if wanted','handover','request'],minWords:25},
  {id:'follow-up',title:'Follow up without an answer',titleAr:'متابعة بلا رد',situation:'You sent a message last week and need an answer.',start:'I am following up on my message from last week.',check:['clear reference','short request','deadline or next step','polite close'],minWords:25},
  {id:'introduce-client',title:'Introduce yourself to a client',titleAr:'التعريف بنفسك للعميل',situation:'You are joining a client project for the first time.',start:'Hello, my name is and I will work with you on this project.',check:['name and role','project','how you help','next step'],minWords:30},
]);
export const workWritingOn = (env = process.env) => env.WORK_WRITING === 'on';
export const workWritingById = id => WORK_WRITING.find(x => x.id === id) || null;
