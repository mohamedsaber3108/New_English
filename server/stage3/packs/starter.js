// Step 2.2: the first five scenes of the 2027 library. The lines are written and checked by the content team: change only `match` words.
// hintAr (step 2.1) is the Arabic help of each step.
export const STARTER_SCENES = [
  {id: 'angry-customer', title: 'Calm an angry customer', level: 'B1', category: 'Call centre', icon: 'MessagesSquare', color: 'coral', minutes: 5, place: 'Customer service line, home internet company', partner: {name: 'Mr Harris', role: 'Customer', mood: 'angry'}, learnerRole: 'Support agent', goal: 'Calm the customer, get the details, and agree on a clear next step.', vocabulary: ['sorry', 'understand', 'account number', 'check', 'technician', 'tomorrow', 'confirm'], goals: [{id: 'empathy', label: 'Show you understand'}, {id: 'details', label: 'Get the account number'}, {id: 'solution', label: 'Offer a clear solution'}, {id: 'confirm', label: 'Confirm the next step'}], start: 'open', nodes: {
    open: {say: 'Finally! My internet has been down for three days and nobody helps me. This is ridiculous!', mood: 'angry', hint: 'Show you understand first: "I\'m really sorry about this. I understand how frustrating it is."', hintAr: 'ابدأ إنك فاهمه ومتأسف', intents: [
      {id: 'empathise', label: 'Show you understand', match: ['i understand', 'sorry about this', 'so sorry', 'i am sorry', 'frustrating', 'i apologise', 'i apologize'], next: 'calmer', goal: 'empathy'},
      {id: 'blunt', label: 'Tell them to calm down', match: ['calm down', 'relax', 'do not shout', 'don\'t shout'], next: 'angrier'},
      {id: 'straight', label: 'Go straight to the account', match: ['account number', 'your number', 'your name', 'your details'], next: 'cold'}]},
    angrier: {say: 'Do NOT tell me to calm down! I pay every month. Do you want to help me or not?', mood: 'furious', hint: 'Repair it: "You\'re right, and I\'m sorry. Let me help you now."', hintAr: 'صلحها: معاك حق، وأنا آسف', intents: [
      {id: 'repair', label: 'Apologise and take control', match: ['you are right', 'you\'re right', 'sorry', 'i apologise', 'i apologize', 'let me help', 'i understand'], next: 'calmer', goal: 'empathy'},
      {id: 'manager', label: 'Offer a manager', match: ['manager', 'supervisor'], next: 'manager'}]},
    manager: {say: 'I don\'t want a manager. I want my internet to work. Can you fix it or not?', mood: 'angry', hint: 'Say yes and show the next step: "Yes, I can help. I\'m sorry for the wait."', hintAr: 'قول إنك هتساعده بنفسك', intents: [
      {id: 'take', label: 'Take ownership', match: ['yes i can', 'i can help', 'let me help', 'sorry', 'i will fix'], next: 'calmer', goal: 'empathy'}]},
    cold: {say: 'Is that all you have to say? Three days! Not even a sorry?', mood: 'angry', hint: 'Say sorry, then ask: "I\'m sorry for the trouble."', hintAr: 'اعتذر عن اللي حصل', intents: [
      {id: 'late-sorry', label: 'Apologise now', match: ['sorry', 'i apologise', 'i apologize', 'i understand', 'frustrating'], next: 'calmer', goal: 'empathy'}]},
    calmer: {say: 'Okay. Thank you for saying that. So what do you need from me?', mood: 'tense', hint: 'Ask politely: "Could I have your account number, please?"', hintAr: 'اطلب رقم الحساب بأدب', intents: [
      {id: 'account', label: 'Ask for the account number', match: ['account number', 'your account', 'customer number'], next: 'check', goal: 'details'},
      {id: 'restart', label: 'Ask about the router', match: ['router', 'restart', 'lights', 'turn it off'], next: 'router'}]},
    router: {say: 'I restarted it ten times already. The red light is still on. What now?', mood: 'tense', hint: 'Thank them and ask for the account: "Thanks for trying that. Could I have your account number?"', hintAr: 'اشكره إنه جرب، واطلب رقم الحساب', intents: [
      {id: 'account2', label: 'Ask for the account number', match: ['account number', 'your account', 'customer number'], next: 'check', goal: 'details'}]},
    check: {say: 'It\'s 4-4-7-1-9. Please don\'t put me on hold again.', mood: 'tense', hint: 'Offer something clear: "I can send a technician tomorrow morning."', hintAr: 'اعرض حل واضح: فني بكرة', intents: [
      {id: 'technician', label: 'Send a technician', match: ['send a technician', 'technician', 'engineer', 'someone to your home', 'visit'], next: 'when', goal: 'solution'},
      {id: 'vague', label: 'Say you will look into it', match: ['look into it', 'call you back', 'as soon as possible', 'we will see'], next: 'vague'}]},
    vague: {say: 'That is what the last person said. I need a real answer. What will happen, and when?', mood: 'angry', hint: 'Give an action and a time: "A technician will visit you tomorrow."', hintAr: 'قول هيحصل إيه وإمتى', intents: [
      {id: 'technician2', label: 'Give an action and a time', match: ['technician', 'engineer', 'tomorrow', 'visit', 'today'], next: 'when', goal: 'solution'}]},
    when: {say: 'Good. What time exactly? I work in the afternoon.', mood: 'calm', hint: 'Confirm: "Between 9 and 11 tomorrow morning. Let me confirm your address."', hintAr: 'أكد الميعاد الصبح', intents: [
      {id: 'morning', label: 'Confirm a morning time', match: ['morning', 'between', 'nine', 'ten', 'eleven', '9', '10', '11', 'confirm'], next: 'close', goal: 'confirm'},
      {id: 'afternoon', label: 'Offer the afternoon', match: ['afternoon', 'evening', 'after lunch'], next: 'clash'}]},
    clash: {say: 'I just told you I work in the afternoon. Can it be earlier?', mood: 'tense', hint: 'Apologise and fix it: "Sorry, my mistake. Tomorrow morning at 10?"', hintAr: 'اعتذر وغيّر الميعاد للصبح', intents: [
      {id: 'fix', label: 'Correct the time', match: ['morning', 'sorry', 'my mistake', 'nine', 'ten', 'eleven', '9', '10', '11'], next: 'close', goal: 'confirm'}]},
    close: {say: 'Perfect. You were very helpful. Thank you, and have a good day.', mood: 'pleased', end: 'success'},
  }},
  {id: 'late-delivery', title: 'Explain a late order', level: 'B1', category: 'Call centre', icon: 'BriefcaseBusiness', color: 'coral', minutes: 6, place: 'Support line, online shop', partner: {name: 'Mrs Clark', role: 'Customer', mood: 'worried'}, learnerRole: 'Support agent', goal: 'Explain the delay honestly, offer a real choice, and confirm it.', vocabulary: ['order number', 'delay', 'refund', 'deliver', 'instead', 'confirm', 'apologise'], goals: [{id: 'own', label: 'Apologise and take the order number'}, {id: 'explain', label: 'Explain the delay honestly'}, {id: 'choice', label: 'Offer something you can really do'}, {id: 'confirm', label: 'Confirm the next step'}], start: 'open', nodes: {
    open: {say: 'Hello. I ordered a birthday present and it has not arrived. The party is on Saturday!', mood: 'worried', hint: 'Show you understand and ask for the number: "I\'m sorry about that. Could I have your order number?"', hintAr: 'اعتذر واطلب رقم الطلب', intents: [
      {id: 'sorry', label: 'Apologise and ask for the order number', match: ['order number', 'sorry', 'i understand', 'apologise', 'apologize'], next: 'number', goal: 'own'},
      {id: 'wait', label: 'Ask her to wait', match: ['please wait', 'just wait', 'one moment', 'hold on'], next: 'nowait'}]},
    nowait: {say: 'I have already waited a week. Can you please check it now?', mood: 'annoyed', hint: 'Take responsibility: "Of course, I\'m sorry. What is your order number?"', hintAr: 'اعتذر واطلب رقم الطلب', intents: [
      {id: 'sorry2', label: 'Apologise and ask for the number', match: ['sorry', 'order number', 'of course', 'check'], next: 'number', goal: 'own'}]},
    number: {say: 'It is 6-2-0-8. So, where is it?', mood: 'worried', hint: 'Be honest about the delay: "It is still in our warehouse. There is a delay of two days."', hintAr: 'قول الحقيقة: الطلب متأخر يومين', intents: [
      {id: 'honest', label: 'Explain the delay', match: ['delay', 'delayed', 'warehouse', 'late', 'on the way', 'still in', 'two days'], next: 'refund', goal: 'explain'},
      {id: 'unsure', label: 'Say you do not know', match: ['i do not know', 'i don\'t know', 'not sure', 'maybe'], next: 'unsure'}]},
    unsure: {say: 'You do not know? Then who does?', mood: 'annoyed', hint: 'Say what you see and what you will do: "I can see a delay in the warehouse. Let me explain."', hintAr: 'قول إنت شايف إيه قدامك', intents: [
      {id: 'honest2', label: 'Explain what you can see', match: ['delay', 'delayed', 'warehouse', 'late', 'i can see', 'let me'], next: 'refund', goal: 'explain'}]},
    refund: {say: 'Two more days? No. I want all my money back today.', mood: 'angry', hint: 'You cannot approve that alone. Say what you can do: "I can\'t approve a refund myself, but I can send it by express for Friday."', hintAr: 'مش من صلاحيتك ترجع الفلوس. قول تقدر تعمل إيه', intents: [
      {id: 'offer', label: 'Offer express delivery', match: ['express', 'friday', 'faster', 'send it', 'before saturday'], next: 'sure', goal: 'choice'},
      {id: 'promise', label: 'Promise a refund today', match: ['refund you', 'money back', 'yes i will refund', 'refund today'], next: 'trap'},
      {id: 'refuse', label: 'Just say no', match: ['no refund', 'i can\'t', 'i cannot', 'not possible', 'impossible'], next: 'hardno'}]},
    trap: {say: 'Good. So the money will be in my account today? Can you confirm that?', mood: 'hopeful', hint: 'Correct yourself honestly: "I\'m sorry, I made a mistake. I need my manager for a refund, but I can send it express today."', hintAr: 'صلح غلطتك بصراحة واعرض شحن سريع', intents: [
      {id: 'correct', label: 'Correct yourself and offer express', match: ['mistake', 'manager', 'express', 'sorry', 'actually i can', 'friday'], next: 'sure', goal: 'choice'}]},
    hardno: {say: 'So you are not going to help me at all?', mood: 'angry', hint: 'Say what you CAN do: "I can send it by express, so it arrives on Friday."', hintAr: 'قول اللي تقدر تعمله، مش اللي ما تقدرش', intents: [
      {id: 'offer2', label: 'Offer something real', match: ['express', 'friday', 'i can send', 'i can offer', 'manager', 'faster'], next: 'sure', goal: 'choice'}]},
    sure: {say: 'Hmm. Friday would work. But how do I know it will really come this time?', mood: 'unsure', hint: 'Give proof: "I\'ll email you the tracking number in ten minutes."', hintAr: 'اديها دليل، زي رقم تتبع', intents: [
      {id: 'proof', label: 'Promise a tracking number', match: ['tracking', 'email', 'message', 'text you', 'call you', 'number'], next: 'confirm'},
      {id: 'trust', label: 'Say "trust me"', match: ['trust me', 'do not worry', 'don\'t worry', 'of course', 'i promise'], next: 'proof'}]},
    proof: {say: 'I have heard that before. Can you send me something in writing?', mood: 'unsure', hint: 'Say: "Yes. I\'ll send you an email with the tracking number."', hintAr: 'اعرض إيميل فيه رقم التتبع', intents: [
      {id: 'proof2', label: 'Offer an email', match: ['email', 'tracking', 'message', 'send you'], next: 'confirm'}]},
    confirm: {say: 'That is better. So what happens now?', mood: 'calm', hint: 'Repeat the plan: "Just to confirm, it will arrive on Friday, and you\'ll get the tracking number by email."', hintAr: 'كرر الاتفاق كله في جملة', intents: [
      {id: 'recap', label: 'Repeat the plan clearly', match: ['to confirm', 'confirm', 'friday', 'arrive', 'you will get', 'you\'ll get'], next: 'close', goal: 'confirm'}]},
    close: {say: 'Thank you. You were honest with me, and I appreciate that.', mood: 'pleased', end: 'success'},
  }},
  {id: 'meet-neighbour', title: 'Meet your new neighbour', level: 'A1', category: 'Daily life', icon: 'House', color: 'mint', minutes: 4, place: 'The stairs of your building', partner: {name: 'Nora', role: 'Neighbour', mood: 'friendly'}, learnerRole: 'New neighbour', goal: 'Say hello, say who you are, and offer or accept help.', vocabulary: ['name', 'nice', 'live', 'floor', 'from', 'help', 'thank you'], goals: [{id: 'hello', label: 'Greet and give your name'}, {id: 'about', label: 'Say something about you'}, {id: 'ask', label: 'Ask a question back'}, {id: 'bye', label: 'End politely'}], start: 'open', nodes: {
    open: {say: 'Oh, hello! Are you new here?', mood: 'friendly', hint: 'Say yes and your name: "Yes, hi! My name is Omar."', hintAr: 'قول إنك جديد واسمك', intents: [
      {id: 'name', label: 'Say your name', match: ['my name is', 'i am', 'i\'m', 'name\'s'], next: 'nice', goal: 'hello'},
      {id: 'yes', label: 'Only say yes', match: ['yes', 'yeah', 'new here'], next: 'who'}]},
    who: {say: 'Welcome! And what is your name?', mood: 'friendly', hint: 'Say: "My name is Omar."', hintAr: 'قول اسمك', intents: [
      {id: 'name2', label: 'Give your name', match: ['my name is', 'i am', 'i\'m', 'name'], next: 'nice', goal: 'hello'}]},
    nice: {say: 'Nice to meet you! I am Nora. I live on the second floor. Where are you from?', mood: 'friendly', hint: 'Say: "Nice to meet you. I am from Cairo."', hintAr: 'قول إنت منين أو ساكن في الدور الكام', intents: [
      {id: 'from', label: 'Say where you are from', match: ['from', 'cairo', 'egypt', 'alexandria'], next: 'back', goal: 'about'},
      {id: 'floor', label: 'Say your floor', match: ['floor', 'i live', 'flat', 'apartment'], next: 'back', goal: 'about'}]},
    back: {say: 'How nice! It is a quiet building.', mood: 'friendly', hint: 'Ask something back: "And you? Do you live here with your family?"', hintAr: 'ارجع اسألها سؤال، زي "وإنتي؟"', intents: [
      {id: 'ask', label: 'Ask Nora a question', match: ['do you', 'are you', 'and you', 'what do', 'how long', 'where', 'is there'], next: 'answer', goal: 'ask'},
      {id: 'short', label: 'Say it is good', match: ['nice', 'good', 'great', 'okay', 'ok'], next: 'silence'}]},
    silence: {say: 'Yes... So, do you want to ask me anything about the building?', mood: 'waiting', hint: 'Ask: "Is there a supermarket near here?"', hintAr: 'اسأل عن المكان، زي: فيه سوبر ماركت قريب؟', intents: [
      {id: 'ask2', label: 'Ask about the area', match: ['is there', 'where', 'do you', 'are you', 'how', 'supermarket', 'what'], next: 'answer', goal: 'ask'}]},
    answer: {say: 'Good question! Yes, and there is a small shop next door, too. Do you need help with your boxes?', mood: 'kind', hint: 'Say: "Yes, please. Thank you!" or "No, thank you. I am fine."', hintAr: 'اقبل المساعدة أو ارفضها بذوق', intents: [
      {id: 'accept', label: 'Accept the help', match: ['yes', 'please', 'help'], next: 'accepted'},
      {id: 'refuse', label: 'Say no politely', match: ['no thank', 'no thanks', 'i am fine', 'i\'m fine'], next: 'refused'}]},
    accepted: {say: 'Of course. I can take this small one.', mood: 'kind', hint: 'Thank her and say goodbye: "Thank you so much. See you!"', hintAr: 'اشكرها وقول مع السلامة', intents: [
      {id: 'bye1', label: 'Thank her and say goodbye', match: ['thank', 'bye', 'see you', 'goodbye'], next: 'close', goal: 'bye'}]},
    refused: {say: 'No problem. I have to go now.', mood: 'kind', hint: 'Say: "Thank you. Nice to meet you. Goodbye!"', hintAr: 'اشكرها وقول مع السلامة', intents: [
      {id: 'bye2', label: 'Say goodbye', match: ['bye', 'see you', 'nice to meet', 'thank', 'goodbye'], next: 'close', goal: 'bye'}]},
    close: {say: 'See you soon. Welcome to the building!', mood: 'happy', end: 'success'},
  }},
  {id: 'invite-friend', title: 'Invite a friend', level: 'A1', category: 'Social', icon: 'Users', color: 'gold', minutes: 4, place: 'A phone call to a friend', partner: {name: 'Sam', role: 'Friend', mood: 'cheerful'}, learnerRole: 'Host', goal: 'Invite Sam to dinner, find a day that works, and agree the time.', vocabulary: ['dinner', 'come', 'free', 'busy', 'day', 'time', 'see you'], goals: [{id: 'invite', label: 'Invite Sam'}, {id: 'day', label: 'Find another day'}, {id: 'time', label: 'Agree the time'}, {id: 'food', label: 'Answer about the food'}], start: 'open', nodes: {
    open: {say: 'Hi! Good to hear from you. What is up?', mood: 'cheerful', hint: 'Invite him: "Do you want to come to dinner on Friday?"', hintAr: 'اعزمه على العشا وقول اليوم', intents: [
      {id: 'invite', label: 'Invite Sam to dinner', match: ['dinner', 'come to', 'invite', 'iftar', 'lunch', 'my house'], next: 'busy', goal: 'invite'},
      {id: 'chat', label: 'Ask how he is', match: ['how are you', 'fine', 'hello', 'hi'], next: 'chat'}]},
    chat: {say: 'I am good, thanks! Is everything okay?', mood: 'cheerful', hint: 'Now invite him: "Yes! Can you come to dinner on Friday?"', hintAr: 'دلوقتي اعزمه', intents: [
      {id: 'invite2', label: 'Invite Sam to dinner', match: ['dinner', 'come to', 'invite', 'iftar', 'lunch', 'my house'], next: 'busy', goal: 'invite'}]},
    busy: {say: 'Oh, that is so kind! But I am busy on Friday. I work late.', mood: 'sorry', hint: 'Offer another day: "No problem. Are you free on Saturday?"', hintAr: 'اعرض يوم تاني', intents: [
      {id: 'other', label: 'Offer another day', match: ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'another day'], next: 'time', goal: 'day'},
      {id: 'sad', label: 'Just say okay', match: ['okay', 'ok', 'no problem', 'oh no', 'sorry'], next: 'pause'}]},
    pause: {say: 'I really want to come, you know. Maybe a different day?', mood: 'hopeful', hint: 'Give a day: "How about Saturday?"', hintAr: 'قول يوم محدد', intents: [
      {id: 'other2', label: 'Give a new day', match: ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'tomorrow'], next: 'time', goal: 'day'}]},
    time: {say: 'Yes, I am free then! What time?', mood: 'happy', hint: 'Give the time: "At seven o\'clock."', hintAr: 'قول الساعة كام', intents: [
      {id: 'clock', label: 'Say the time', match: ['at six', 'at seven', 'at eight', 'at five', 'o\'clock', 'pm', 'in the evening', '7', '8', '6'], next: 'food', goal: 'time'},
      {id: 'vague', label: 'Say "any time"', match: ['any time', 'anytime', 'you choose', 'when you want'], next: 'exact'}]},
    exact: {say: 'Any time? Tell me one time, so I am not late!', mood: 'joking', hint: 'Say: "Come at seven."', hintAr: 'قول ساعة واحدة واضحة', intents: [
      {id: 'clock2', label: 'Say one clear time', match: ['six', 'seven', 'eight', 'five', '7', '8', '6', 'o\'clock'], next: 'food', goal: 'time'}]},
    food: {say: 'Great. What are we eating? I do not eat fish.', mood: 'curious', hint: 'Say: "Don\'t worry, no fish. We have chicken and rice."', hintAr: 'قول الأكل إيه، وخد بالك إنه مش بياكل سمك', intents: [
      {id: 'menu', label: 'Say what is for dinner', match: ['chicken', 'rice', 'meat', 'vegetables', 'salad', 'no fish', 'soup', 'pasta'], next: 'bring', goal: 'food'},
      {id: 'fish', label: 'Say it is fish', match: ['fish'], next: 'nofish'}]},
    nofish: {say: 'Oh! Sorry, I cannot eat fish. Is there something else?', mood: 'sorry', hint: 'Say: "Yes, of course. I can make chicken."', hintAr: 'اعرض أكل تاني', intents: [
      {id: 'menu2', label: 'Offer something else', match: ['chicken', 'rice', 'meat', 'vegetables', 'salad', 'soup', 'pasta', 'of course'], next: 'bring', goal: 'food'}]},
    bring: {say: 'Perfect! Can I bring something?', mood: 'happy', hint: 'Say: "Just bring yourself!" or "Yes, some juice, please."', hintAr: 'قوله ييجي بس، أو اطلب حاجة بسيطة', intents: [
      {id: 'nothing', label: 'Say no, just come', match: ['just', 'no', 'nothing', 'yourself', 'come'], next: 'close'},
      {id: 'something', label: 'Ask for something small', match: ['juice', 'dessert', 'bread', 'fruit', 'yes', 'please'], next: 'close'}]},
    close: {say: 'Done! Thank you for inviting me. See you then!', mood: 'happy', end: 'success'},
  }},
  {id: 'supermarket-help', title: 'Find it in the supermarket', level: 'A1', category: 'Daily life', icon: 'BookMarked', color: 'mint', minutes: 4, place: 'A supermarket near your home', partner: {name: 'Ali', role: 'Shop assistant', mood: 'helpful'}, learnerRole: 'Customer', goal: 'Find what you need, choose another one, and ask the price.', vocabulary: ['where', 'rice', 'small', 'big', 'another', 'how much', 'bag'], goals: [{id: 'ask', label: 'Ask where something is'}, {id: 'choose', label: 'Choose another one'}, {id: 'price', label: 'Ask the price'}, {id: 'thanks', label: 'Finish politely'}], start: 'open', nodes: {
    open: {say: 'Hello. Can I help you?', mood: 'helpful', hint: 'Ask: "Yes, please. Where is the rice?"', hintAr: 'اسأل الرز فين', intents: [
      {id: 'where', label: 'Ask where it is', match: ['where is', 'where are', 'i need', 'i want', 'looking for', 'do you have'], next: 'gone', goal: 'ask'},
      {id: 'yes', label: 'Only say yes', match: ['yes', 'please'], next: 'what'}]},
    what: {say: 'Sure. What do you need?', mood: 'helpful', hint: 'Say: "I need rice, please."', hintAr: 'قول محتاج إيه', intents: [
      {id: 'need', label: 'Say what you need', match: ['i need', 'i want', 'rice', 'looking for', 'where'], next: 'gone', goal: 'ask'}]},
    gone: {say: 'It was here, next to the pasta. Sorry, the small bag is finished today. We only have the big one, or another brand.', mood: 'sorry', hint: 'Choose: "The other brand is fine." or "Can I see the big bag?"', hintAr: 'اختار النوع التاني أو الكيس الكبير', intents: [
      {id: 'other', label: 'Take the other brand', match: ['other', 'another', 'different', 'brand'], next: 'other', goal: 'choose'},
      {id: 'big', label: 'Take the big bag', match: ['big', 'large'], next: 'big', goal: 'choose'},
      {id: 'no', label: 'Say you do not want it', match: ['no thank', 'no thanks', 'tomorrow'], next: 'tomorrow'}]},
    tomorrow: {say: 'We get more tomorrow at nine. But the other brand is good, and it is cheaper.', mood: 'helpful', hint: 'Say: "Okay, I will take the other brand."', hintAr: 'وافق على النوع التاني', intents: [
      {id: 'other2', label: 'Take the other brand', match: ['okay', 'ok', 'other', 'take', 'try', 'cheaper'], next: 'other', goal: 'choose'}]},
    other: {say: 'Good choice. Many people like this one. Here you are.', mood: 'helpful', hint: 'Ask: "How much is it?"', hintAr: 'اسأل بكام', intents: [
      {id: 'price', label: 'Ask the price', match: ['how much', 'price', 'cost'], next: 'price', goal: 'price'},
      {id: 'take', label: 'Say you will take it', match: ['take it', 'thank', 'okay', 'ok'], next: 'askprice'}]},
    big: {say: 'Here you are. It is five kilos, so it is heavy.', mood: 'helpful', hint: 'Ask: "How much is it?"', hintAr: 'اسأل بكام، أو قول إنه تقيل', intents: [
      {id: 'price2', label: 'Ask the price', match: ['how much', 'price', 'cost'], next: 'price', goal: 'price'},
      {id: 'heavy', label: 'Say it is too heavy', match: ['heavy', 'too big', 'small'], next: 'other'}]},
    askprice: {say: 'Do you want to know the price first?', mood: 'helpful', hint: 'Say: "Yes. How much is it?"', hintAr: 'اسأل على السعر', intents: [
      {id: 'price3', label: 'Ask the price', match: ['how much', 'price', 'cost', 'yes'], next: 'price', goal: 'price'}]},
    price: {say: 'It is forty pounds. Do you need anything else?', mood: 'helpful', hint: 'Say: "No, that is all. Thank you."', hintAr: 'قول كفاية كده وشكرًا', intents: [
      {id: 'done', label: 'Say that is all', match: ['that is all', 'that\'s all', 'no thank', 'no thanks', 'nothing', 'thank'], next: 'close', goal: 'thanks'},
      {id: 'more', label: 'Ask for one more thing', match: ['yes', 'also', 'milk', 'bread', 'eggs', 'sugar'], next: 'more'}]},
    more: {say: 'Yes, that is in the next row, on the left.', mood: 'helpful', hint: 'Say: "Great, thank you for your help."', hintAr: 'اشكره على المساعدة', intents: [
      {id: 'thanks', label: 'Thank him', match: ['thank', 'great', 'perfect'], next: 'close', goal: 'thanks'}]},
    close: {say: 'You are welcome. Have a nice day!', mood: 'happy', end: 'success'},
  }},
];
