// Phase 3, step 3.5: original five-episode stories.
const episode = (id, title, text, question, options, answer, newWord) => ({id, title, text, question, options, answer, newWord});
export const STORIES = Object.freeze([
  {id:'last-train',level:'A2',title:'The last train',episodes:[
    episode('1','A late start','Maha leaves work late and reaches the station as the last train is announced.','What does Maha hear?',['A bus announcement','A train announcement','A weather report'],1,'station'),
    episode('2','A new plan','The train is full, so Maha asks a worker about another route.','Why does Maha ask for help?',['The train is full','She lost her phone','The station is closed'],0,'route'),
    episode('3','A kind message','Maha sends her family a message and tells them about the delay.','Who receives the message?',['Her manager','Her family','A neighbour'],1,'delay'),
    episode('4','A small choice','She can wait for a later train or take a bus from the next street.','What choices does she have?',['A taxi or a plane','A train or a bus','A bike or a boat'],1,'choice'),
    episode('5','Home at last','Maha arrives home safely and writes down the new route for tomorrow.','What does she write?',['A new route','A shopping list','A work report'],0,'safely'),
  ]},
  {id:'first-client',level:'B1',title:'The first client',episodes:[1,2,3,4,5].map((n) => episode(String(n), `Client day ${n}`, `On day ${n}, Kareem listens carefully, asks one clear question and records the next step.`, 'What does Kareem record?', ['The next step','A phone password','A train number'], 0, n === 1 ? 'client' : 'next step'))},
  {id:'small-change',level:'B2',title:'A small change',episodes:[1,2,3,4,5].map((n) => episode(String(n), `The change ${n}`, `In episode ${n}, the team tests a small change, checks the result and improves the plan.`, 'What does the team check?', ['The result','The weather','A ticket'], 0, n === 1 ? 'test' : 'result'))},
]);
export const storyLevels = ['A2','B1','B2'];
