// The English course: units of short lessons. Each lesson teaches six words (with the Arabic meaning and an example),
// one sentence pattern, a speaking line, and links to a practice that already exists (a situation, a reader text or a
// guided scene). The quiz is built from the words (see lessonQuiz in course.js), so the content stays in one place.
// Plain module (no JSX): tests and the server can import it.
const L = (id, title, goal, words, pattern, speak, practice) => ({id, title, goal, words: words.map(([en, ar, ex]) => ({en, ar, ex})), pattern, speak, practice});

export const COURSE = [
  {id: 'foundation', level: 'A1', title: 'First words, real moments', desc: 'Greetings, numbers, food and simple questions for the first days.', color: 'mint', lessons: [
    L('f1', 'Hello and goodbye', 'Greet people and say your name.', [
      ['hello', 'مرحبًا', 'Hello, my name is Sara.'], ['goodbye', 'مع السلامة', 'Goodbye, see you tomorrow.'], ['name', 'اسم', 'What is your name?'],
      ['nice', 'لطيف', 'Nice to meet you.'], ['meet', 'يقابل', 'I am happy to meet you.'], ['morning', 'صباح', 'Good morning, everyone.']],
      {form: 'My name is ___. Nice to meet you.', examples: ['My name is Omar. Nice to meet you.', 'Hi, I am Laila. Nice to meet you too.']},
      'Hello, my name is Ahmed. Nice to meet you.', {kind: 'situation', id: 'cafe-order'}),
    L('f2', 'Where are you from?', 'Say where you are from and where you live.', [
      ['country', 'بلد', 'Egypt is a big country.'], ['city', 'مدينة', 'I live in a busy city.'], ['live', 'يسكن', 'I live in Cairo.'],
      ['from', 'من', 'I am from Alexandria.'], ['near', 'قريب من', 'My flat is near the station.'], ['street', 'شارع', 'My street is quiet.']],
      {form: 'I am from ___. I live in ___.', examples: ['I am from Egypt. I live in Giza.', 'She is from Tanta. She lives in Cairo now.']},
      'I am from Egypt and I live in Cairo.', {kind: 'reader', id: 'a1-morning'}),
    L('f3', 'Numbers and prices', 'Ask how much something costs and understand the answer.', [
      ['how much', 'بكام', 'How much is this bag?'], ['price', 'سعر', 'The price is fifty pounds.'], ['cheap', 'رخيص', 'This shirt is cheap.'],
      ['expensive', 'غالي', 'That phone is very expensive.'], ['pay', 'يدفع', 'Can I pay by card?'], ['change', 'الباقي / الفكة', 'Here is your change.']],
      {form: 'How much is ___? It is ___ pounds.', examples: ['How much is the coffee? It is thirty pounds.', 'How much are these shoes? They are 900 pounds.']},
      'Excuse me, how much is this?', {kind: 'reader', id: 'a1-market'}),
    L('f4', 'At the café', 'Order a drink and something to eat politely.', [
      ['would like', 'عايز / أحب', 'I would like a tea, please.'], ['menu', 'قائمة الطعام', 'Can I see the menu?'], ['sugar', 'سكر', 'No sugar, please.'],
      ['small', 'صغير', 'A small coffee, please.'], ['large', 'كبير', 'Can I have a large juice?'], ['bill', 'الحساب', 'Can we have the bill, please?']],
      {form: 'I would like ___, please.', examples: ['I would like a cappuccino, please.', 'We would like two sandwiches, please.']},
      'I would like a small coffee with milk, please.', {kind: 'situation', id: 'cafe-order'}),
    L('f5', 'My family', 'Talk about the people in your family.', [
      ['mother', 'أم', 'My mother is a teacher.'], ['father', 'أب', 'My father works in a bank.'], ['brother', 'أخ', 'I have one brother.'],
      ['sister', 'أخت', 'My sister is twelve years old.'], ['married', 'متزوج', 'My brother is married.'], ['children', 'أطفال', 'They have two children.']],
      {form: 'I have ___. He / She is ___.', examples: ['I have two sisters. They are students.', 'I have a brother. He is an engineer.']},
      'I have one brother and two sisters.', {kind: 'reader', id: 'a1-morning'}),
    L('f6', 'My day', 'Describe your daily routine with times.', [
      ['wake up', 'يصحى', 'I wake up at seven.'], ['breakfast', 'فطار', 'I eat breakfast at home.'], ['work', 'شغل / يشتغل', 'I go to work by metro.'],
      ['lunch', 'غدا', 'We have lunch at three.'], ['evening', 'مساء', 'In the evening I watch TV.'], ['sleep', 'ينام', 'I sleep at eleven.']],
      {form: 'I ___ at ___ o\'clock.', examples: ['I wake up at six o\'clock.', 'She starts work at nine o\'clock.']},
      'I wake up at seven and I go to work at eight.', {kind: 'reader', id: 'a1-morning'}),
    L('f7', 'Asking the way', 'Ask for a place and follow simple directions.', [
      ['where', 'فين', 'Where is the bank?'], ['left', 'شمال', 'Turn left at the corner.'], ['right', 'يمين', 'The pharmacy is on the right.'],
      ['straight', 'على طول', 'Go straight for two minutes.'], ['corner', 'ناصية', 'The café is on the corner.'], ['next to', 'جنب', 'The hotel is next to the park.']],
      {form: 'Excuse me, where is ___?', examples: ['Excuse me, where is the station?', 'Excuse me, where is the nearest pharmacy?']},
      'Excuse me, where is the metro station?', {kind: 'situation', id: 'directions'}),
    L('f8', 'Shopping for clothes', 'Ask for a size and a colour, and try something on.', [
      ['size', 'مقاس', 'Do you have this in a bigger size?'], ['colour', 'لون', 'I like this colour.'], ['try on', 'يقيس', 'Can I try it on?'],
      ['fitting room', 'غرفة القياس', 'The fitting room is over there.'], ['tight', 'ضيق', 'These jeans are too tight.'], ['receipt', 'إيصال', 'Keep the receipt, please.']],
      {form: 'Do you have this in ___?', examples: ['Do you have this in blue?', 'Do you have this in a medium?']},
      'Do you have this shirt in a medium size?', {kind: 'situation', id: 'shopping-return'}),
  ]},
  {id: 'everyday', level: 'A2', title: 'Find your voice', desc: 'Travel, health, plans and the past: talk about real days.', color: 'blue', lessons: [
    L('e1', 'At the airport', 'Check in, talk about bags and find your gate.', [
      ['passport', 'باسبور', 'Here is my passport.'], ['boarding pass', 'كارت الصعود', 'Your boarding pass, please.'], ['luggage', 'شنط', 'I have one piece of luggage.'],
      ['gate', 'بوابة', 'The flight leaves from gate 12.'], ['delayed', 'متأخر', 'Our flight is delayed.'], ['window seat', 'كرسي جنب الشباك', 'Can I have a window seat?']],
      {form: 'Could you tell me ___?', examples: ['Could you tell me where gate 12 is?', 'Could you tell me when boarding starts?']},
      'Could you tell me where gate twelve is, please?', {kind: 'scenario', id: 'airport'}),
    L('e2', 'Hotel check-in', 'Check in, ask about the room and report a problem.', [
      ['reservation', 'حجز', 'I have a reservation for two nights.'], ['single room', 'أوضة فردي', 'I booked a single room.'], ['key', 'مفتاح', 'Here is your key card.'],
      ['air conditioning', 'تكييف', 'The air conditioning is not working.'], ['towel', 'فوطة', 'Could I have an extra towel?'], ['check out', 'يسيب الفندق', 'What time is check out?']],
      {form: 'There is a problem with ___.', examples: ['There is a problem with the shower.', 'There is a problem with my key card.']},
      'Hello, I have a reservation under the name Hassan.', {kind: 'situation', id: 'hotel-problem'}),
    L('e3', 'At the doctor', 'Describe how you feel and understand advice.', [
      ['headache', 'صداع', 'I have a bad headache.'], ['fever', 'سخونية', 'My son has a fever.'], ['cough', 'كحة', 'I have had a cough for three days.'],
      ['medicine', 'دوا', 'Take this medicine twice a day.'], ['appointment', 'ميعاد', 'I would like to make an appointment.'], ['rest', 'راحة', 'You need to rest at home.']],
      {form: 'I have had ___ for ___ days.', examples: ['I have had a sore throat for two days.', 'She has had a fever since Monday.']},
      'I have had a headache for two days.', {kind: 'situation', id: 'doctor-visit'}),
    L('e4', 'Last weekend', 'Talk about what you did in the past.', [
      ['visited', 'زار', 'I visited my grandmother.'], ['went', 'راح', 'We went to the beach.'], ['bought', 'اشترى', 'I bought new shoes.'],
      ['saw', 'شاف', 'We saw a great film.'], ['stayed', 'قعد / فضل', 'I stayed at home on Saturday.'], ['enjoyed', 'استمتع', 'We really enjoyed the trip.']],
      {form: 'Last weekend I ___.', examples: ['Last weekend I went to Alexandria with friends.', 'Last weekend I stayed at home and cooked.']},
      'Last weekend I visited my family and we had lunch together.', {kind: 'reader', id: 'a2-trip'}),
    L('e5', 'Making plans', 'Invite someone and agree a time.', [
      ['free', 'فاضي', 'Are you free on Friday?'], ['plan', 'خطة', 'Do you have any plans tonight?'], ['invite', 'يعزم', 'I want to invite you to dinner.'],
      ['meet up', 'نتقابل', 'Let\'s meet up after work.'], ['busy', 'مشغول', 'Sorry, I am busy on Thursday.'], ['how about', 'إيه رأيك في', 'How about Saturday at six?']],
      {form: 'Are you free on ___? How about ___?', examples: ['Are you free on Sunday? How about lunch?', 'Are you free tonight? How about a film?']},
      'Are you free on Friday? How about dinner at eight?', {kind: 'situation', id: 'small-talk'}),
    L('e6', 'On the phone', 'Book something by phone and spell your name.', [
      ['speak to', 'أكلم', 'Can I speak to the manager?'], ['hold on', 'استنى لحظة', 'Hold on, please.'], ['book', 'يحجز', 'I would like to book a table.'],
      ['spell', 'يتهجى', 'Could you spell your name?'], ['available', 'متاح', 'Is Tuesday available?'], ['call back', 'يتصل تاني', 'Can you call me back later?']],
      {form: 'I would like to book ___ for ___.', examples: ['I would like to book a table for four.', 'I would like to book an appointment for Monday.']},
      'Hello, I would like to book a table for two at eight o\'clock.', {kind: 'situation', id: 'phone-booking'}),
    L('e7', 'A new job', 'Talk about your job and your workplace.', [
      ['colleague', 'زميل', 'My colleagues are friendly.'], ['manager', 'مدير', 'My manager is very helpful.'], ['office', 'مكتب', 'Our office is in Nasr City.'],
      ['salary', 'مرتب', 'The salary is good.'], ['shift', 'وردية', 'I work the morning shift.'], ['responsible for', 'مسؤول عن', 'I am responsible for the accounts.']],
      {form: 'I work as ___. I am responsible for ___.', examples: ['I work as a nurse. I am responsible for ten patients.', 'I work as a designer. I am responsible for the website.']},
      'I work as an accountant and I am responsible for the monthly reports.', {kind: 'reader', id: 'a2-new-job'}),
    L('e8', 'Returning something', 'Explain a problem with something you bought and ask for a refund.', [
      ['refund', 'استرجاع الفلوس', 'I would like a refund, please.'], ['exchange', 'يبدل', 'Can I exchange it for a bigger one?'], ['broken', 'مكسور / بايظ', 'The screen is broken.'],
      ['receipt', 'إيصال', 'Do you have the receipt?'], ['faulty', 'فيه عيب', 'This charger is faulty.'], ['policy', 'سياسة', 'What is your return policy?']],
      {form: 'I bought this ___ ago, but ___.', examples: ['I bought this two days ago, but it does not work.', 'I bought these yesterday, but they are too small.']},
      'I bought this kettle last week, but it does not work.', {kind: 'situation', id: 'shopping-return'}),
  ]},
  {id: 'independent', level: 'B1', title: 'The world opens up', desc: 'Work, money, opinions and longer conversations.', color: 'gold', lessons: [
    L('i1', 'Job interview basics', 'Introduce yourself and talk about your experience.', [
      ['experience', 'خبرة', 'I have three years of experience in sales.'], ['strength', 'نقطة قوة', 'My main strength is communication.'], ['weakness', 'نقطة ضعف', 'One weakness is that I worry about details.'],
      ['team', 'فريق', 'I enjoy working in a team.'], ['deadline', 'آخر ميعاد', 'I always meet my deadlines.'], ['achieve', 'يحقق', 'Last year I achieved my sales target.']],
      {form: 'I have ___ years of experience in ___.', examples: ['I have five years of experience in customer service.', 'I have two years of experience in marketing.']},
      'I have three years of experience in sales and I enjoy working in a team.', {kind: 'situation', id: 'job-interview'}),
    L('i2', 'Opening a bank account', 'Ask about accounts, fees and cards.', [
      ['account', 'حساب', 'I would like to open a savings account.'], ['fee', 'رسوم', 'Is there a monthly fee?'], ['transfer', 'تحويل', 'How long does a transfer take?'],
      ['ID', 'بطاقة / إثبات شخصية', 'Please bring your national ID.'], ['interest', 'فايدة', 'What is the interest rate?'], ['withdraw', 'يسحب', 'How much can I withdraw per day?']],
      {form: 'Is there ___? How long does ___ take?', examples: ['Is there a fee for transfers? How long does it take?', 'Is there a minimum balance? How long does the card take?']},
      'I would like to open an account. Is there a monthly fee?', {kind: 'situation', id: 'bank-account'}),
    L('i3', 'Working from home', 'Compare working from home and in the office.', [
      ['flexible', 'مرن', 'My hours are flexible.'], ['commute', 'مشوار الشغل', 'I save two hours of commute.'], ['distraction', 'حاجة بتشتت', 'There are many distractions at home.'],
      ['productive', 'منتج', 'I am more productive in the morning.'], ['lonely', 'وحيد', 'Sometimes it feels lonely.'], ['balance', 'توازن', 'It helps my work-life balance.']],
      {form: 'On the one hand ___. On the other hand ___.', examples: ['On the one hand it saves time. On the other hand it can feel lonely.', 'On the one hand the office is noisy. On the other hand I see my team.']},
      'On the one hand I save time, but on the other hand I miss my colleagues.', {kind: 'reader', id: 'b1-remote'}),
    L('i4', 'Giving your opinion', 'Agree, disagree and give a reason.', [
      ['I think', 'أعتقد', 'I think that is a good idea.'], ['agree', 'يوافق', 'I completely agree with you.'], ['disagree', 'يختلف', 'I am afraid I disagree.'],
      ['reason', 'سبب', 'The main reason is the price.'], ['point', 'نقطة', 'That is a fair point.'], ['however', 'لكن / ومع ذلك', 'However, it takes a lot of time.']],
      {form: 'I see your point, but I think ___ because ___.', examples: ['I see your point, but I think we should wait because prices will fall.', 'I see your point, but I think the train is better because it is faster.']},
      'I see your point, but I think we should try a different plan.', {kind: 'reader', id: 'b1-apps'}),
    L('i5', 'Small talk at work', 'Start and keep a friendly conversation going.', [
      ['weekend', 'أجازة آخر الأسبوع', 'How was your weekend?'], ['busy', 'مشغول', 'It has been a busy week.'], ['catch up', 'نتكلم ونعرف الأخبار', 'Let\'s catch up over coffee.'],
      ['by the way', 'بالمناسبة', 'By the way, congratulations on the new role.'], ['sounds', 'يبان', 'That sounds great.'], ['anyway', 'على العموم', 'Anyway, I should get back to work.']],
      {form: 'How was ___? That sounds ___!', examples: ['How was your trip? That sounds amazing!', 'How was the meeting? That sounds stressful!']},
      'How was your weekend? Did you do anything nice?', {kind: 'situation', id: 'small-talk'}),
    L('i6', 'Emails at work', 'Write a short, polite work email.', [
      ['regarding', 'بخصوص', 'I am writing regarding the invoice.'], ['attached', 'مرفق', 'Please find the report attached.'], ['confirm', 'يأكد', 'Could you confirm the date?'],
      ['as soon as possible', 'في أسرع وقت', 'Please reply as soon as possible.'], ['kind regards', 'مع خالص التحية', 'Kind regards, Mona'], ['follow up', 'متابعة', 'I am following up on my last email.']],
      {form: 'I am writing regarding ___. Could you please ___?', examples: ['I am writing regarding the meeting. Could you please send the agenda?', 'I am writing regarding my order. Could you please confirm the delivery date?']},
      'I am writing regarding the meeting on Monday.', {kind: 'reader', id: 'a2-new-job'}),
    L('i7', 'Travel problems', 'Deal with a missed connection or a lost bag.', [
      ['missed', 'فاته', 'I missed my connecting flight.'], ['lost', 'ضايع', 'My suitcase is lost.'], ['report', 'يبلغ', 'I need to report a lost bag.'],
      ['compensation', 'تعويض', 'Can I get compensation?'], ['next flight', 'الرحلة اللي بعدها', 'When is the next flight?'], ['voucher', 'قسيمة', 'They gave us a meal voucher.']],
      {form: 'What should I do if ___?', examples: ['What should I do if my bag does not arrive?', 'What should I do if I miss the last train?']},
      'Excuse me, I missed my connection. When is the next flight?', {kind: 'scenario', id: 'airport'}),
    L('i8', 'Talking about the future', 'Talk about plans, predictions and hopes.', [
      ['going to', 'ناوي', 'I am going to study abroad.'], ['probably', 'غالبًا', 'It will probably rain tomorrow.'], ['hope', 'يتمنى', 'I hope to get a promotion.'],
      ['goal', 'هدف', 'My goal is to speak English fluently.'], ['in five years', 'بعد خمس سنين', 'In five years I want my own business.'], ['save', 'يحوش', 'I am saving for a car.']],
      {form: 'Next year I am going to ___. I hope ___.', examples: ['Next year I am going to learn to drive. I hope it is not too hard.', 'Next year I am going to change jobs. I hope I find something better.']},
      'Next year I am going to start my own small business.', {kind: 'reader', id: 'b1-apps'}),
  ]},
  {id: 'confident', level: 'B2', title: 'Make your point', desc: 'Meetings, negotiation, complaints and clear explanations.', color: 'lilac', lessons: [
    L('c1', 'Leading a meeting', 'Open a meeting, keep it on track and close it.', [
      ['agenda', 'جدول الأعمال', 'Let\'s go through the agenda.'], ['move on', 'ننتقل', 'Shall we move on to the next point?'], ['action point', 'مهمة متفق عليها', 'Let\'s note the action points.'],
      ['summarise', 'يلخص', 'Let me summarise what we agreed.'], ['input', 'رأي / مساهمة', 'Thanks for your input.'], ['wrap up', 'نختم', 'Let\'s wrap up here.']],
      {form: 'Before we move on, could we ___?', examples: ['Before we move on, could we agree on the budget?', 'Before we move on, could we hear from the sales team?']},
      'Let\'s go through the agenda and then agree on the action points.', {kind: 'situation', id: 'team-meeting'}),
    L('c2', 'Negotiating', 'Make an offer, push back and reach a deal.', [
      ['offer', 'عرض', 'We can offer a ten percent discount.'], ['counter-offer', 'عرض مقابل', 'Here is our counter-offer.'], ['compromise', 'حل وسط', 'Let\'s find a compromise.'],
      ['terms', 'شروط', 'We need to agree on the payment terms.'], ['flexible', 'مرن', 'We can be flexible on the delivery date.'], ['deal', 'اتفاق', 'I think we have a deal.']],
      {form: 'If you can ___, we could ___.', examples: ['If you can pay in advance, we could lower the price.', 'If you can order more units, we could deliver for free.']},
      'If you can order two hundred units, we could offer a better price.', {kind: 'situation', id: 'team-meeting'}),
    L('c3', 'Making a complaint', 'Complain clearly and firmly, and ask for a solution.', [
      ['unacceptable', 'مش مقبول', 'This delay is unacceptable.'], ['disappointed', 'محبط', 'I am very disappointed with the service.'], ['escalate', 'يصعد الشكوى', 'I would like to escalate this issue.'],
      ['resolve', 'يحل', 'How will you resolve this?'], ['reference number', 'رقم مرجعي', 'My reference number is 4471.'], ['expect', 'يتوقع', 'I expect a full refund.']],
      {form: 'I am calling about ___. I would like you to ___.', examples: ['I am calling about my internet connection. I would like you to send a technician.', 'I am calling about a wrong charge. I would like you to refund it.']},
      'I am calling about my order. It is two weeks late and I would like a refund.', {kind: 'situation', id: 'complaint-call'}),
    L('c4', 'Presenting an idea', 'Structure a short presentation and handle questions.', [
      ['first of all', 'أولًا', 'First of all, thank you for coming.'], ['benefit', 'ميزة / فايدة', 'The main benefit is lower cost.'], ['data', 'بيانات', 'The data shows a clear trend.'],
      ['in conclusion', 'في الختام', 'In conclusion, we should launch in March.'], ['question', 'سؤال', 'That is a good question.'], ['recommend', 'يوصي', 'I recommend that we start small.']],
      {form: 'The main reason / benefit is ___. That is why I recommend ___.', examples: ['The main benefit is speed. That is why I recommend the new system.', 'The main reason is cost. That is why I recommend a smaller office.']},
      'First of all, I would like to explain the main benefit of this plan.', {kind: 'reader', id: 'b1-apps'}),
    L('c5', 'Explaining a process', 'Explain how something works, step by step.', [
      ['first', 'الأول', 'First, you create an account.'], ['then', 'بعدين', 'Then you choose a plan.'], ['once', 'بمجرد ما', 'Once it is approved, you get an email.'],
      ['make sure', 'اتأكد', 'Make sure you save your work.'], ['step', 'خطوة', 'The next step is the payment.'], ['finally', 'في الآخر', 'Finally, you receive the certificate.']],
      {form: 'First ___. Once ___, ___.', examples: ['First you fill in the form. Once it is checked, you pay the fee.', 'First we test the product. Once it passes, we ship it.']},
      'First you fill in the form, then you send it, and finally you wait for the email.', {kind: 'reader', id: 'b1-remote'}),
    L('c6', 'Polite disagreement', 'Disagree diplomatically and suggest an alternative.', [
      ['I take your point', 'فاهم وجهة نظرك', 'I take your point, but there is a risk.'], ['concern', 'قلق / تخوف', 'My main concern is the timeline.'], ['alternative', 'بديل', 'Could we consider an alternative?'],
      ['risk', 'مخاطرة', 'There is a risk of delay.'], ['suggest', 'يقترح', 'I would suggest a test first.'], ['on balance', 'بعد الموازنة', 'On balance, I prefer option B.']],
      {form: 'I take your point, but ___. Could we ___ instead?', examples: ['I take your point, but the budget is tight. Could we start with one city instead?', 'I take your point, but it is risky. Could we run a small test instead?']},
      'I take your point, but my main concern is the cost.', {kind: 'situation', id: 'team-meeting'}),
  ]},
  {id: 'mastery', level: 'C1', title: 'Precision and presence', desc: 'Persuasion, nuance and confident speaking in any setting.', color: 'coral', lessons: [
    L('m1', 'Persuading people', 'Build an argument that convinces.', [
      ['evidence', 'دليل', 'The evidence clearly supports this.'], ['compelling', 'مقنع', 'That is a compelling argument.'], ['outweigh', 'يرجح على', 'The benefits outweigh the costs.'],
      ['address', 'يتعامل مع', 'Let me address that concern.'], ['crucial', 'جوهري', 'Timing is crucial here.'], ['undeniably', 'بلا شك', 'This is undeniably the better option.']],
      {form: 'Not only ___, but ___ as well.', examples: ['Not only is it cheaper, but it is faster as well.', 'Not only will it save time, but it will reduce errors as well.']},
      'Not only is this plan cheaper, but it is also faster to deliver.', {kind: 'situation', id: 'complaint-call'}),
    L('m2', 'Handling difficult calls', 'Stay calm and in control when a call gets tense.', [
      ['frustrating', 'مضايق', 'I understand this is frustrating.'], ['look into', 'يبص في / يراجع', 'I will look into it right away.'], ['clarify', 'يوضح', 'Could I just clarify one point?'],
      ['appreciate', 'يقدر', 'I appreciate your patience.'], ['in the meantime', 'في الوقت ده', 'In the meantime, here is a temporary fix.'], ['outcome', 'نتيجة', 'What outcome would you like?']],
      {form: 'I completely understand ___. What I can do is ___.', examples: ['I completely understand your frustration. What I can do is call you back within an hour.', 'I completely understand. What I can do is send a replacement today.']},
      'I completely understand your frustration. Let me look into it right away.', {kind: 'situation', id: 'complaint-call'}),
    L('m3', 'Hedging and nuance', 'Sound careful and precise instead of too direct.', [
      ['tend to', 'يميل إن', 'Customers tend to prefer shorter videos.'], ['arguably', 'ممكن نقول', 'This is arguably our best product.'], ['to some extent', 'لحد ما', 'I agree to some extent.'],
      ['it seems', 'يبدو', 'It seems that sales are slowing down.'], ['likely', 'مرجح', 'It is likely to change next year.'], ['somewhat', 'نوعًا ما', 'The results were somewhat disappointing.']],
      {form: 'It seems that ___, although ___.', examples: ['It seems that the plan works, although it is too early to be sure.', 'It seems that users like it, although some find it slow.']},
      'It seems that the new design works, although we need more data.', {kind: 'reader', id: 'b1-apps'}),
    L('m4', 'Telling a story well', 'Tell a story with tension and a clear ending.', [
      ['all of a sudden', 'فجأة', 'All of a sudden, the lights went out.'], ['meanwhile', 'في نفس الوقت', 'Meanwhile, my phone was ringing.'], ['it turned out', 'طلع إن', 'It turned out that he was the manager.'],
      ['eventually', 'في الآخر', 'Eventually, we found the hotel.'], ['to my surprise', 'لمفاجأتي', 'To my surprise, she said yes.'], ['looking back', 'لما أبص ورا', 'Looking back, it was a great lesson.']],
      {form: 'I had just ___ when ___.', examples: ['I had just arrived when the meeting was cancelled.', 'We had just left the house when it started to rain.']},
      'I had just left the office when, all of a sudden, my boss called me.', {kind: 'reader', id: 'a2-trip'}),
    L('m5', 'Speaking at an interview', 'Answer hard interview questions with examples.', [
      ['challenge', 'تحدي', 'The biggest challenge was the deadline.'], ['initiative', 'مبادرة', 'I took the initiative to fix the process.'], ['outcome', 'نتيجة', 'The outcome was a 20% increase.'],
      ['lead', 'يقود', 'I led a team of five people.'], ['feedback', 'ملاحظات / تقييم', 'I asked my manager for feedback.'], ['learn from', 'يتعلم من', 'I learned a lot from that mistake.']],
      {form: 'In my last role, I ___. As a result, ___.', examples: ['In my last role, I redesigned the onboarding. As a result, complaints fell by half.', 'In my last role, I led a small team. As a result, we finished a month early.']},
      'In my last role I led a team of five, and as a result we finished early.', {kind: 'situation', id: 'job-interview'}),
    L('m6', 'Wrapping up with impact', 'End a talk or a meeting in a way people remember.', [
      ['key takeaway', 'أهم حاجة نطلع بيها', 'The key takeaway is simple.'], ['to sum up', 'باختصار', 'To sum up, we are on track.'], ['next steps', 'الخطوات الجاية', 'Here are the next steps.'],
      ['commit', 'يلتزم', 'Can we commit to this date?'], ['follow through', 'يكمل للآخر', 'We need to follow through on this.'], ['thank', 'يشكر', 'Thank you all for your time.']],
      {form: 'If you remember one thing, remember that ___.', examples: ['If you remember one thing, remember that small steps add up.', 'If you remember one thing, remember that the customer comes first.']},
      'To sum up, the key takeaway is that small steps every day make a big difference.', {kind: 'situation', id: 'team-meeting'}),
  ]},
];

export const ALL_LESSONS = COURSE.flatMap(u => u.lessons.map((l, i) => ({...l, unit: u.id, level: u.level, index: i + 1})));
export const lessonById = id => ALL_LESSONS.find(l => l.id === id) || null;
