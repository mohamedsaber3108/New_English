// Stage 3 built-in situations library: seventeen branching role-plays from A1 to C1. All partners, places and businesses
// are invented for practice. Admins can disable any of these and add their own (Control Center > Situations).
import {STARTER_SCENES} from './packs/starter.js';
import {WORK_SCENES} from './packs/work.js';
const I = (id, label, match, next, extra = {}) => ({id, label, match, next, ...extra});

const CORE = [
  {id: 'cafe-order', title: 'Order at a café', level: 'A1', category: 'Daily life', icon: 'Coffee', color: 'gold', minutes: 4,
    place: 'The Corner Bean café', partner: {name: 'Lina', role: 'Barista', mood: 'cheerful'}, learnerRole: 'Customer',
    goal: 'Order a drink and a snack, then pay.', vocabulary: ['coffee', 'tea', 'small', 'large', 'please', 'how much', 'card'],
    goals: [{id: 'order', label: 'Order a drink'}, {id: 'size', label: 'Choose a size'}, {id: 'snack', label: 'Answer about food'}, {id: 'pay', label: 'Pay for the order'}],
    start: 'hello', nodes: {
      hello: {say: 'Hi! Welcome to the Corner Bean. What can I get you today?', hint: 'Try: "Can I have a coffee, please?"', intents: [
        I('coffee', 'Order a coffee', ['coffee', 'latte', 'cappuccino', 'espresso', 'americano'], 'size', {goal: 'order'}),
        I('tea', 'Order a tea', ['tea', 'green tea', 'chai'], 'size', {goal: 'order'}),
        I('juice', 'Order a juice', ['juice', 'orange juice', 'water', 'smoothie'], 'size', {goal: 'order'}),
        I('menu', 'Ask for the menu', ['menu', 'what do you have', 'recommend', 'suggest'], 'recommend')]},
      recommend: {say: 'Our most popular drink is the vanilla latte. We also have fresh orange juice and mint tea.', hint: 'Choose one: "I will have the vanilla latte, please."', intents: [
        I('latte', 'Take the latte', ['latte', 'vanilla', 'coffee'], 'size', {goal: 'order'}),
        I('tea', 'Take the mint tea', ['tea', 'mint'], 'size', {goal: 'order'}),
        I('juice', 'Take the juice', ['juice', 'orange'], 'size', {goal: 'order'})]},
      size: {say: 'Great choice. Small, medium or large?', hint: 'Say a size: "A small one, please."', intents: [
        I('small', 'Small', ['small'], 'snack', {goal: 'size'}), I('medium', 'Medium', ['medium', 'regular'], 'snack', {goal: 'size'}), I('large', 'Large', ['large', 'big'], 'snack', {goal: 'size'})]},
      snack: {say: 'Would you like something to eat with that? The croissants are still warm.', hint: 'Try: "Yes, one croissant, please." or "No, thank you."', intents: [
        I('yes', 'Yes, a croissant', ['yes', 'croissant', 'sure', 'muffin', 'cake', 'sandwich'], 'pay', {goal: 'snack', reply: 'Lovely.'}),
        I('no', 'No, thanks', ['no', 'no thank you', 'not today', 'just the drink', 'nothing'], 'pay', {goal: 'snack', reply: 'No problem.'})]},
      pay: {say: 'That comes to four dollars fifty. Cash or card?', mood: 'cheerful', hint: 'Try: "By card, please."', intents: [
        I('card', 'Pay by card', ['card', 'credit', 'debit', 'contactless', 'tap'], 'bye', {goal: 'pay'}),
        I('cash', 'Pay in cash', ['cash', 'here you are', 'here you go', 'keep the change'], 'bye', {goal: 'pay'}),
        I('price', 'Ask the price again', ['how much', 'sorry', 'again', 'repeat'], 'pay', {reply: 'Sure, it is four dollars fifty.'})]},
      bye: {say: 'Thank you! Your order will be ready at the end of the counter. Have a great day!', end: 'success', mood: 'happy'},
    }},

  {id: 'airport-checkin', title: 'Airport check-in', level: 'A2', category: 'Travel', icon: 'Plane', color: 'blue', minutes: 6,
    place: 'Terminal 2, check-in desk', partner: {name: 'Mr. Hart', role: 'Airline agent', mood: 'professional'}, learnerRole: 'Passenger',
    goal: 'Check in, drop your bag, handle a delay and find your gate.', vocabulary: ['passport', 'boarding pass', 'luggage', 'window', 'aisle', 'delayed', 'gate'],
    goals: [{id: 'docs', label: 'Show your documents'}, {id: 'bags', label: 'Check your bag'}, {id: 'seat', label: 'Choose a seat'}, {id: 'delay', label: 'Ask about the delay'}, {id: 'gate', label: 'Find the gate'}],
    start: 'hello', nodes: {
      hello: {say: 'Good morning. Where are you flying today, and may I see your passport?', hint: 'Try: "Good morning. I am flying to London. Here is my passport."', intents: [
        I('passport', 'Give passport', ['passport', 'here is', 'here you are', 'flying to', 'going to', 'ticket'], 'bags', {goal: 'docs'})]},
      bags: {say: 'Thank you. How many bags are you checking in today?', hint: 'Try: "Just one bag, please."', intents: [
        I('one', 'One bag', ['one', 'a bag', 'one bag', 'one suitcase', 'single'], 'seat', {goal: 'bags'}),
        I('two', 'Two bags', ['two', 'two bags', 'two suitcases'], 'extra', {goal: 'bags'}),
        I('none', 'Only hand luggage', ['no bags', 'hand luggage', 'carry on', 'only this', 'none'], 'seat', {goal: 'bags'})]},
      extra: {say: 'Your ticket includes one bag. The second bag costs thirty dollars. Is that okay?', hint: 'Say yes or ask a question: "Is there another option?"', intents: [
        I('ok', 'Accept the fee', ['yes', 'okay', 'fine', 'pay', 'sure'], 'seat'), I('no', 'Decline', ['no', 'too expensive', 'only one', 'leave', 'another option', 'other option'], 'seat', {reply: 'No problem, just one bag then.'})]},
      seat: {say: 'Would you prefer a window or an aisle seat?', hint: 'Try: "A window seat, please."', intents: [
        I('window', 'Window', ['window'], 'delay', {goal: 'seat'}), I('aisle', 'Aisle', ['aisle', 'corridor'], 'delay', {goal: 'seat'}), I('any', 'Either', ['any', 'either', 'doesn\'t matter', 'no preference'], 'delay', {goal: 'seat'})]},
      delay: {say: 'I need to tell you something: the flight is delayed by forty-five minutes.', mood: 'apologetic', hint: 'Ask about it: "What time does it leave now?"', intents: [
        I('time', 'Ask the new time', ['what time', 'new time', 'when', 'how long', 'leave', 'depart'], 'gate', {goal: 'delay', reply: 'The new departure time is ten fifteen.'}),
        I('why', 'Ask why', ['why', 'reason', 'what happened'], 'gate', {goal: 'delay', reply: 'It is because of the weather. The new departure time is ten fifteen.'}),
        I('ok', 'Accept it', ['okay', 'no problem', 'fine', 'alright'], 'gate', {reply: 'Thank you for understanding.'})]},
      gate: {say: 'Here is your boarding pass. Do you have any other questions?', hint: 'Ask: "Which gate do I go to?"', intents: [
        I('gate', 'Ask for the gate', ['gate', 'where do i go', 'which way', 'boarding'], 'bye', {goal: 'gate', reply: 'Gate twelve, boarding starts at nine forty-five.'}),
        I('no', 'No questions', ['no', 'that\'s all', 'thank you', 'thanks'], 'bye')]},
      bye: {say: 'Have a pleasant flight!', end: 'success', mood: 'happy'},
    }},

  {id: 'hotel-problem', title: 'Hotel room problem', level: 'A2', category: 'Travel', icon: 'Building2', color: 'lilac', minutes: 6,
    place: 'Seaview Hotel, front desk', partner: {name: 'Sara', role: 'Receptionist', mood: 'helpful'}, learnerRole: 'Guest',
    goal: 'Report a problem with your room and agree on a solution.', vocabulary: ['room', 'air conditioning', 'noisy', 'change', 'key', 'breakfast'],
    goals: [{id: 'problem', label: 'Explain the problem'}, {id: 'detail', label: 'Give details'}, {id: 'solution', label: 'Agree on a solution'}, {id: 'extra', label: 'Ask about breakfast'}],
    start: 'hello', nodes: {
      hello: {say: 'Good evening, front desk. How can I help you?', hint: 'Try: "Hello, there is a problem with my room."', intents: [
        I('problem', 'Report a problem', ['problem', 'issue', 'not working', 'broken', 'complain', 'wrong'], 'what', {goal: 'problem'}),
        I('ac', 'Air conditioning', ['air conditioning', 'ac', 'hot', 'cold'], 'number', {goal: 'problem'}),
        I('noise', 'Noise', ['noisy', 'noise', 'loud'], 'number', {goal: 'problem'})]},
      what: {say: "I'm sorry to hear that. What exactly is the problem?", mood: 'concerned', hint: 'Say what: "The air conditioning is not working."', intents: [
        I('ac', 'Air conditioning', ['air conditioning', 'ac', 'hot', 'cold', 'heater'], 'number', {goal: 'detail'}),
        I('noise', 'Noise', ['noisy', 'noise', 'loud', 'music', 'street'], 'number', {goal: 'detail'}),
        I('dirty', 'Not clean', ['dirty', 'clean', 'towels', 'bathroom'], 'number', {goal: 'detail'})]},
      number: {say: 'Which room are you in, please?', hint: 'Try: "I am in room 214."', intents: [I('num', 'Give room number', ['room', 'number', 'two', 'three', 'four', 'one', 'five', '1', '2', '3', '4', '5'], 'offer', {goal: 'detail'})]},
      offer: {say: 'I can send someone in twenty minutes, or I can move you to another room right now. Which do you prefer?', hint: 'Choose: "I would like to change rooms, please."', intents: [
        I('move', 'Change room', ['change', 'move', 'another room', 'new room', 'different room'], 'breakfast', {goal: 'solution', reply: 'Of course. Here is the key for room 305.'}),
        I('fix', 'Wait for repair', ['send', 'fix', 'repair', 'wait', 'someone'], 'breakfast', {goal: 'solution', reply: 'Okay, a technician is on the way.'})]},
      breakfast: {say: 'Is there anything else I can do for you?', hint: 'Ask: "What time is breakfast?"', intents: [
        I('bf', 'Ask about breakfast', ['breakfast', 'what time', 'restaurant', 'eat'], 'bye', {goal: 'extra', reply: 'Breakfast is from seven to ten on the first floor.'}),
        I('no', 'Nothing else', ['no', 'that\'s all', 'thank you', 'thanks'], 'bye')]},
      bye: {say: 'Enjoy your stay, and sorry again for the trouble.', end: 'success', mood: 'happy'},
    }},

  {id: 'doctor-visit', title: 'At the doctor', level: 'A2', category: 'Health', icon: 'ShieldCheck', color: 'coral', minutes: 6,
    place: 'Green Valley clinic', partner: {name: 'Dr. Adams', role: 'Doctor', mood: 'calm'}, learnerRole: 'Patient',
    goal: 'Describe your symptoms and understand the advice.', vocabulary: ['headache', 'fever', 'cough', 'since', 'medicine', 'allergic'],
    goals: [{id: 'symptom', label: 'Describe a symptom'}, {id: 'time', label: 'Say how long'}, {id: 'allergy', label: 'Answer about allergies'}, {id: 'advice', label: 'Ask about the medicine'}],
    start: 'hello', nodes: {
      hello: {say: 'Hello, please sit down. What seems to be the problem today?', hint: 'Try: "I have a bad headache and a fever."', intents: [
        I('sym', 'Describe symptoms', ['headache', 'fever', 'cough', 'sore throat', 'stomach', 'pain', 'hurts', 'sick', 'tired', 'cold'], 'since', {goal: 'symptom'})]},
      since: {say: 'I see. How long have you felt like this?', hint: 'Use "since" or "for": "For three days."', intents: [
        I('time', 'Say how long', ['since', 'for', 'days', 'day', 'week', 'yesterday', 'morning', 'hours'], 'allergy', {goal: 'time'})]},
      allergy: {say: 'Are you allergic to any medicine?', hint: 'Try: "No, I am not allergic to anything."', intents: [
        I('no', 'No allergies', ['no', 'not allergic', 'nothing', 'don\'t think so'], 'advice', {goal: 'allergy'}),
        I('yes', 'Yes, allergic', ['yes', 'allergic to', 'penicillin', 'aspirin'], 'advice', {goal: 'allergy', reply: 'Thank you, I will note that.'})]},
      advice: {say: 'It looks like the flu. Rest, drink lots of water, and take this medicine twice a day. Any questions?', hint: 'Ask: "Should I take it before or after meals?"', intents: [
        I('how', 'Ask how to take it', ['how', 'before', 'after', 'meals', 'food', 'how often', 'how many'], 'bye', {goal: 'advice', reply: 'After meals, with a glass of water.'}),
        I('work', 'Ask about work', ['work', 'school', 'go out', 'stay home'], 'bye', {goal: 'advice', reply: 'Stay home for two days, please.'}),
        I('no', 'No questions', ['no', 'thank you', 'thanks', 'that\'s clear'], 'bye')]},
      bye: {say: 'Get well soon. Come back if you do not feel better in three days.', end: 'success'},
    }},

  {id: 'shopping-return', title: 'Return a jacket', level: 'A2', category: 'Daily life', icon: 'BookMarked', color: 'mint', minutes: 5,
    place: 'Urban Thread clothing store', partner: {name: 'Omar', role: 'Shop assistant', mood: 'friendly'}, learnerRole: 'Customer',
    goal: 'Return an item and choose a refund or exchange.', vocabulary: ['receipt', 'refund', 'exchange', 'size', 'too small', 'colour'],
    goals: [{id: 'return', label: 'Say you want to return it'}, {id: 'reason', label: 'Give the reason'}, {id: 'receipt', label: 'Show the receipt'}, {id: 'choice', label: 'Choose refund or exchange'}],
    start: 'hello', nodes: {
      hello: {say: 'Hi there! Can I help you with something?', hint: 'Try: "I would like to return this jacket."', intents: [I('ret', 'Return the jacket', ['return', 'bring back', 'give back', 'jacket', 'bought'], 'why', {goal: 'return'})]},
      why: {say: 'Sure. Can I ask why you are returning it?', hint: 'Give a reason: "It is too small."', intents: [I('reason', 'Explain the reason', ['small', 'big', 'size', 'colour', 'color', 'don\'t like', 'broken', 'hole', 'fit'], 'receipt', {goal: 'reason'})]},
      receipt: {say: 'No problem. Do you have the receipt?', hint: 'Try: "Yes, here it is."', intents: [
        I('yes', 'Show it', ['yes', 'here', 'receipt', 'here it is'], 'choice', {goal: 'receipt'}),
        I('no', 'Lost it', ['no', 'lost', 'forgot', 'don\'t have'], 'noreceipt')]},
      noreceipt: {say: 'Without the receipt I can only offer an exchange or store credit. Is that okay?', hint: 'Answer: "Okay, I will take an exchange."', intents: [I('ok', 'Accept', ['okay', 'exchange', 'credit', 'fine', 'yes'], 'size', {goal: 'choice'})]},
      choice: {say: 'Thank you. Would you like a refund, or would you like to exchange it for another size?', hint: 'Choose: "Can I exchange it for a medium?"', intents: [
        I('refund', 'Refund', ['refund', 'money back', 'my money'], 'bye', {goal: 'choice', reply: 'Done. The money will be back on your card in three days.'}),
        I('exchange', 'Exchange', ['exchange', 'another size', 'medium', 'large', 'swap', 'change'], 'size', {goal: 'choice'})]},
      size: {say: 'Here is a bigger size. Would you like to try it on?', hint: 'Try: "Yes, where is the fitting room?"', intents: [I('try', 'Try it on', ['yes', 'try', 'fitting room', 'changing room'], 'bye', {reply: 'The fitting room is on the left.'}), I('no', 'No need', ['no', 'it\'s fine', 'okay'], 'bye')]},
      bye: {say: 'Thanks for shopping with us!', end: 'success', mood: 'happy'},
    }},

  {id: 'directions', title: 'Ask for directions', level: 'A1', category: 'Travel', icon: 'MapPinned', color: 'blue', minutes: 4,
    place: 'A busy street in the city centre', partner: {name: 'Mia', role: 'Local resident', mood: 'friendly'}, learnerRole: 'Visitor',
    goal: 'Find the way to the museum and check how long it takes.', vocabulary: ['excuse me', 'where', 'turn left', 'turn right', 'straight', 'far'],
    goals: [{id: 'ask', label: 'Ask politely'}, {id: 'repeat', label: 'Check the directions'}, {id: 'far', label: 'Ask how far'}],
    start: 'hello', nodes: {
      hello: {say: 'Yes? Can I help you?', hint: 'Try: "Excuse me, where is the museum?"', intents: [I('ask', 'Ask the way', ['where', 'museum', 'how do i get', 'looking for', 'way to'], 'dir', {goal: 'ask'})]},
      dir: {say: 'Go straight for two blocks, then turn left at the bank. The museum is on your right.', hint: 'Check: "So, straight, then left at the bank?"', intents: [
        I('check', 'Repeat to check', ['straight', 'left', 'bank', 'so', 'right'], 'far', {goal: 'repeat', reply: 'Exactly!'}),
        I('again', 'Ask again', ['again', 'repeat', 'sorry', 'slowly'], 'dir', {reply: 'Of course.'})]},
      far: {say: 'Anything else?', hint: 'Ask: "Is it far from here?"', intents: [
        I('far', 'Ask distance', ['far', 'how long', 'minutes', 'walk', 'bus'], 'bye', {goal: 'far', reply: 'It is about ten minutes on foot.'}), I('no', 'Say thanks', ['no', 'thank', 'thanks'], 'bye')]},
      bye: {say: 'Enjoy the museum!', end: 'success', mood: 'happy'},
    }},

  {id: 'job-interview', title: 'Job interview', level: 'B1', category: 'Work', icon: 'BriefcaseBusiness', color: 'gold', minutes: 8,
    place: 'Brightline Studio meeting room', partner: {name: 'Ms. Reed', role: 'Hiring manager', mood: 'professional'}, learnerRole: 'Candidate',
    goal: 'Introduce yourself, give a concrete example and ask a smart question.', vocabulary: ['experience', 'team', 'project', 'responsible', 'result', 'strength', 'improve'],
    goals: [{id: 'intro', label: 'Introduce yourself'}, {id: 'example', label: 'Give a concrete example'}, {id: 'weak', label: 'Handle the weakness question'}, {id: 'why', label: 'Say why this company'}, {id: 'ask', label: 'Ask your own question'}],
    start: 'hello', nodes: {
      hello: {say: 'Thanks for coming in. Could you start by telling me a little about yourself?', hint: 'Try: "I am a ... with three years of experience in ..."', intents: [I('intro', 'Introduce yourself', ['i am', 'my name', 'experience', 'years', 'work as', 'graduated', 'studied', 'worked'], 'example', {goal: 'intro'})]},
      example: {say: 'Interesting. Tell me about a project you are proud of. What was your role?', hint: 'Use: "I was responsible for... The result was..."', intents: [I('ex', 'Describe a project', ['project', 'responsible', 'led', 'built', 'managed', 'team', 'result', 'role', 'created'], 'weak', {goal: 'example', xp: 10})]},
      weak: {say: 'Good. What would you say is one of your weaknesses?', mood: 'curious', hint: 'Be honest and show progress: "I used to..., so now I..."', intents: [
        I('w', 'Name a weakness and a fix', ['weakness', 'improve', 'working on', 'used to', 'learning', 'sometimes', 'perfectionist', 'public speaking', 'delegate'], 'why', {goal: 'weak'}),
        I('none', 'Say you have none', ['no weakness', 'don\'t have', 'none'], 'weak2')]},
      weak2: {say: 'Everyone has something to work on. Can you think of one area you want to improve?', hint: 'Try: "I am working on my time management."', intents: [I('w', 'Name one', ['improve', 'working on', 'time', 'management', 'speaking', 'skill', 'get better', 'be better'], 'why', {goal: 'weak'})]},
      why: {say: 'Why do you want to work with us?', hint: 'Connect your goals: "I admire your... and I want to..."', intents: [I('why', 'Explain your motivation', ['because', 'admire', 'culture', 'grow', 'products', 'mission', 'learn', 'reputation', 'interested'], 'ask', {goal: 'why'})]},
      ask: {say: 'Great. Do you have any questions for me?', hint: 'Ask: "What does a typical day look like in this role?"', intents: [
        I('q', 'Ask a question', ['what', 'how', 'team', 'typical day', 'next step', 'growth', 'training', 'challenges'], 'bye', {goal: 'ask', reply: 'Good question. The team is small and you would work closely with design.'}),
        I('no', 'No questions', ['no', 'nothing', 'that\'s all'], 'bye', {reply: 'Okay.'})]},
      bye: {say: 'Thank you, it was nice to meet you. We will be in touch this week.', end: 'success'},
    }},

  {id: 'phone-booking', title: 'Book a table by phone', level: 'A2', category: 'Daily life', icon: 'MessageCircle', color: 'mint', minutes: 5,
    place: 'Phone call to Olive Tree Bistro', partner: {name: 'Tom', role: 'Restaurant host', mood: 'busy'}, learnerRole: 'Caller',
    goal: 'Book a table for a day, time and number of people.', vocabulary: ['book', 'reservation', 'table', 'people', 'tonight', 'name'],
    goals: [{id: 'book', label: 'Ask to book'}, {id: 'people', label: 'Say how many people'}, {id: 'time', label: 'Agree on a time'}, {id: 'name', label: 'Give your name'}],
    start: 'hello', nodes: {
      hello: {say: 'Olive Tree Bistro, Tom speaking. How can I help?', hint: 'Try: "Hi, I would like to book a table, please."', intents: [I('b', 'Book a table', ['book', 'reservation', 'reserve', 'table'], 'people', {goal: 'book'})]},
      people: {say: 'Sure. For how many people?', hint: 'Try: "For four people."', intents: [I('p', 'Number of people', ['people', 'two', 'three', 'four', 'five', 'six', 'us', 'person', '2', '3', '4', '5', '6'], 'time', {goal: 'people'})]},
      time: {say: 'And what time would you like?', hint: 'Try: "At eight o\'clock tonight."', intents: [I('t', 'Say a time', ['eight', 'seven', 'nine', 'o\'clock', 'pm', 'tonight', 'evening', 'half past', 'at 6', 'at 7', 'at 8', 'at 9', 'at 10'], 'full', {goal: 'time'})]},
      full: {say: "I'm afraid we are fully booked then. Is half past nine okay?", mood: 'apologetic', hint: 'Accept or ask: "Do you have anything earlier?"', intents: [
        I('ok', 'Accept', ['okay', 'yes', 'fine', 'half past nine', 'sure', 'that works'], 'name', {goal: 'time'}),
        I('earlier', 'Ask earlier', ['earlier', 'before', 'six', 'other time'], 'name', {goal: 'time', reply: 'We have a table at six thirty, then.'})]},
      name: {say: 'Perfect. Can I have a name for the reservation?', hint: 'Try: "It is under the name Ahmed."', intents: [I('n', 'Give your name', ['name', 'under the name', 'it\'s', 'my name is', 'i am'], 'bye', {goal: 'name'})]},
      bye: {say: 'Great, you are all booked. See you then!', end: 'success', mood: 'happy'},
    }},

  {id: 'team-meeting', title: 'Disagree in a meeting', level: 'B2', category: 'Work', icon: 'UsersRound', color: 'lilac', minutes: 8,
    place: 'Weekly product meeting', partner: {name: 'Daniel', role: 'Project lead', mood: 'determined'}, learnerRole: 'Team member',
    goal: 'Politely disagree, give a reason, offer an alternative and agree next steps.', vocabulary: ['i see your point', 'however', 'concern', 'deadline', 'suggest', 'alternative', 'agree'],
    goals: [{id: 'ack', label: 'Acknowledge the idea'}, {id: 'concern', label: 'Raise a concern'}, {id: 'alt', label: 'Suggest an alternative'}, {id: 'next', label: 'Agree next steps'}],
    start: 'hello', nodes: {
      hello: {say: 'I think we should launch the new feature next Monday, even if testing is not finished. What do you think?', hint: 'Start softly: "I see your point, however..."', intents: [
        I('soft', 'Acknowledge then disagree', ['i see your point', 'i understand', 'good idea but', 'however', 'i agree but', 'that makes sense but'], 'why', {goal: 'ack', xp: 10}),
        I('hard', 'Disagree directly', ['no', 'bad idea', 'disagree', 'wrong'], 'tone')]},
      tone: {say: 'Hmm, that sounds a bit strong. Can you explain?', mood: 'surprised', hint: 'Soften it: "Sorry, what I mean is..."', reask: 'Could you explain your view?', intents: [I('soft', 'Soften and explain', ['sorry', 'what i mean', 'i understand', 'concern', 'worried', 'risk'], 'why', {goal: 'ack'})]},
      why: {say: 'Okay, what is your main concern?', hint: 'Give a reason: "My concern is that users may find bugs."', intents: [I('c', 'Explain the concern', ['concern', 'bugs', 'risk', 'quality', 'users', 'testing', 'problems', 'worried', 'customers'], 'alt', {goal: 'concern'})]},
      alt: {say: 'Fair. But the client really wants it soon. What do you suggest?', hint: 'Offer an option: "What if we launch to 10% of users first?"', intents: [I('a', 'Suggest an alternative', ['suggest', 'what if', 'how about', 'instead', 'could we', 'small group', 'beta', 'percent', 'delay', 'week'], 'next', {goal: 'alt', xp: 10})]},
      next: {say: 'I like that. So what are the next steps?', hint: 'Summarise: "I will finish testing by Thursday, and you can update the client."', intents: [I('n', 'Agree next steps', ['i will', 'we will', 'by', 'thursday', 'friday', 'update', 'next', 'then', 'plan'], 'bye', {goal: 'next'})]},
      bye: {say: 'Great, that is a much better plan. Thanks for pushing back.', end: 'success', mood: 'happy'},
    }},

  {id: 'bank-account', title: 'Open a bank account', level: 'B1', category: 'Services', icon: 'LockKeyhole', color: 'blue', minutes: 6,
    place: 'Northside Bank branch', partner: {name: 'Ms. Patel', role: 'Bank adviser', mood: 'professional'}, learnerRole: 'Customer',
    goal: 'Open an account, choose the type and ask about fees.', vocabulary: ['account', 'savings', 'current', 'fee', 'interest', 'proof of address', 'card'],
    goals: [{id: 'open', label: 'Ask to open an account'}, {id: 'type', label: 'Choose the account type'}, {id: 'docs', label: 'Answer about documents'}, {id: 'fees', label: 'Ask about fees'}],
    start: 'hello', nodes: {
      hello: {say: 'Good afternoon. How can I help you today?', hint: 'Try: "I would like to open a bank account."', intents: [I('o', 'Open an account', ['open', 'account', 'new account'], 'type', {goal: 'open'})]},
      type: {say: 'Of course. Would you like a current account for everyday spending, or a savings account?', hint: 'Choose and explain: "A current account, because..."', intents: [
        I('cur', 'Current account', ['current', 'everyday', 'spending', 'checking', 'salary'], 'docs', {goal: 'type'}),
        I('sav', 'Savings account', ['savings', 'save', 'interest'], 'docs', {goal: 'type'}),
        I('diff', 'Ask the difference', ['difference', 'which', 'is better', 'explain'], 'type', {reply: 'A current account comes with a card; a savings account pays more interest.'})]},
      docs: {say: 'I will need your ID and a proof of address. Do you have them with you?', hint: 'Try: "I have my passport, but not a proof of address."', intents: [
        I('yes', 'Yes', ['yes', 'here', 'passport', 'id', 'both'], 'fees', {goal: 'docs'}),
        I('no', 'Missing one', ['no', 'not', 'don\'t have', 'forgot', 'missing'], 'fees', {goal: 'docs', reply: 'That is fine; you can upload it online within a week.'})]},
      fees: {say: 'Everything is ready. Do you have any questions before you sign?', hint: 'Ask: "Is there a monthly fee?"', intents: [
        I('f', 'Ask about fees', ['fee', 'cost', 'charge', 'monthly', 'free', 'pay'], 'bye', {goal: 'fees', reply: 'There is no monthly fee if you deposit your salary.'}),
        I('card', 'Ask about the card', ['card', 'when', 'arrive', 'online'], 'bye', {reply: 'Your card will arrive in five working days.'})]},
      bye: {say: 'Welcome to Northside Bank!', end: 'success', mood: 'happy'},
    }},

  {id: 'small-talk', title: 'Small talk at an event', level: 'B1', category: 'Social', icon: 'MessagesSquare', color: 'coral', minutes: 6,
    place: 'A networking evening', partner: {name: 'Jake', role: 'Guest', mood: 'relaxed'}, learnerRole: 'Guest',
    goal: 'Start a conversation, find something in common and keep it going.', vocabulary: ['nice to meet you', 'what do you do', 'interesting', 'weekend', 'hobby', 'actually'],
    goals: [{id: 'greet', label: 'Greet and introduce yourself'}, {id: 'ask', label: 'Ask a follow-up question'}, {id: 'share', label: 'Share something personal'}, {id: 'close', label: 'Close the chat politely'}],
    start: 'hello', nodes: {
      hello: {say: 'Hi! I don\'t think we have met. I\'m Jake.', hint: 'Try: "Nice to meet you, Jake. I am ..."', intents: [I('g', 'Introduce yourself', ['nice to meet you', 'i am', 'my name', 'hello', 'hi', 'pleasure'], 'job', {goal: 'greet'})]},
      job: {say: 'So, what brings you here tonight?', hint: 'Answer and ask back: "I work in ... What about you?"', intents: [I('a', 'Answer and ask back', ['what about you', 'and you', 'what do you do', 'how about you', 'work', 'friend', 'invited'], 'jake', {goal: 'ask'})]},
      jake: {say: 'I design mobile games, actually. Do you play games, or what do you like doing in your free time?', hint: 'Share: "I love hiking. Last weekend I..."', intents: [I('s', 'Share a hobby', ['i like', 'i love', 'i enjoy', 'hobby', 'weekend', 'read', 'football', 'play', 'travel', 'cook', 'gym'], 'more', {goal: 'share'})]},
      more: {say: 'Oh, that sounds great! How did you get into that?', hint: 'Keep it going: "Well, it started when..."', intents: [I('m', 'Tell a short story', ['started', 'when', 'friend', 'years ago', 'because', 'first time', 'always'], 'close')]},
      close: {say: 'Oh, I think my colleague is waving at me.', hint: 'Close: "It was great talking to you. See you around!"', intents: [I('c', 'Close politely', ['nice talking', 'great talking', 'see you', 'nice to meet', 'catch up', 'bye', 'enjoy'], 'bye', {goal: 'close'})]},
      bye: {say: 'Likewise! Let\'s stay in touch.', end: 'success', mood: 'happy'},
    }},

  {id: 'complaint-call', title: 'Handle a delivery complaint', level: 'C1', category: 'Services', icon: 'PlugZap', color: 'gold', minutes: 8,
    place: 'Customer service call, Swiftbox Delivery', partner: {name: 'Agent Kim', role: 'Support agent', mood: 'scripted'}, learnerRole: 'Customer',
    goal: 'Explain the issue firmly but politely and negotiate fair compensation.', vocabulary: ['order number', 'damaged', 'unacceptable', 'compensation', 'refund', 'escalate', 'reasonable'],
    goals: [{id: 'issue', label: 'State the issue clearly'}, {id: 'ref', label: 'Give the order number'}, {id: 'push', label: 'Push back on the first offer'}, {id: 'deal', label: 'Reach an agreement'}],
    start: 'hello', nodes: {
      hello: {say: 'Thank you for calling Swiftbox. My name is Kim. How may I assist you?', hint: 'Be clear: "My parcel arrived damaged, and it was three days late."', intents: [I('i', 'State the issue', ['damaged', 'broken', 'late', 'never arrived', 'missing', 'wrong', 'problem', 'complaint'], 'ref', {goal: 'issue'})]},
      ref: {say: 'I am sorry to hear that. Could I have your order number, please?', hint: 'Try: "Sure, it is SB 4 5 2 1."', intents: [I('r', 'Give the number', ['order number', 'it is', 'number', 'sb', 'one', 'two', 'four', 'five', '1', '2', '4', '5'], 'offer', {goal: 'ref'})]},
      offer: {say: 'Thank you. I can offer you a ten percent discount on your next order.', hint: 'Push back politely: "I appreciate that, but I don\'t think it is reasonable because..."', intents: [
        I('push', 'Push back politely', ['appreciate', 'not reasonable', 'not enough', 'however', 'i would expect', 'unacceptable', 'refund', 'replacement'], 'offer2', {goal: 'push', xp: 10}),
        I('accept', 'Accept', ['okay', 'fine', 'accept', 'alright'], 'bye2')]},
      offer2: {say: 'I understand your frustration. I could arrange a full refund or a free replacement sent by express.', mood: 'conciliatory', hint: 'Choose and confirm details: "A replacement, please. When will it arrive?"', intents: [
        I('rep', 'Replacement', ['replacement', 'new one', 'send another', 'express'], 'confirm', {goal: 'deal'}),
        I('ref', 'Refund', ['refund', 'money back'], 'confirm', {goal: 'deal'}),
        I('esc', 'Escalate', ['manager', 'supervisor', 'escalate'], 'offer2', {reply: 'My manager approved the same options.'})]},
      confirm: {say: 'Done. You will receive a confirmation email within the hour. Is there anything else?', hint: 'Confirm and close: "Could you send me a reference number?"', intents: [I('c', 'Confirm and close', ['reference', 'confirm', 'email', 'thank', 'that\'s all', 'no'], 'bye', {reply: 'Your reference is C-7781.'})]},
      bye2: {say: 'Great, the discount code will be emailed to you.', end: 'success'},
      bye: {say: 'Thank you for your patience. Have a good day.', end: 'success', mood: 'happy'},
    }},
];

export const BUILTIN_SITUATIONS = [...CORE, ...STARTER_SCENES, ...WORK_SCENES];
