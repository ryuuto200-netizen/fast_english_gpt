const phrases = [
  ['come in handy', '役に立つ', 'This little flashlight might come in handy.', 'この小さな懐中電灯が役に立つかもしれない。'],
  ['run out of steam', '勢いを失う', 'The team ran out of steam in the final minutes.', 'チームは終盤に勢いを失った。'],
  ['get the hang of it', 'こつをつかむ', 'I finally got the hang of it after a few tries.', '何度か試して、ようやくこつをつかんだ。'],
  ['make ends meet', '何とかやりくりする', 'They took on extra work to make ends meet.', '彼らは何とかやりくりするために仕事を増やした。'],
  ['keep a low profile', '目立たないようにする'],
  ['go out on a limb', '思い切って危険を冒す'],
  ['pick up the pace', 'ペースを上げる'],
  ['draw the line', '許容できる限度を示す'],
  ['bring someone up to speed', '人に最新の状況を伝える'],
  ['take a rain check', 'またの機会にする'],
  ['if anything', 'どちらかといえば'],
  ['for the most part', 'おおむね'],
  ['at short notice', '急な知らせを受けて'],
  ['out of the blue', '突然に'],
  ['on second thought', '考え直してみると'],
  ['as a rule of thumb', '大まかな目安として'],
];

export const demo = {
  units: [{unit: 1, title: 'サンプル', pages: ''}],
  items: phrases.map(([english, japanese, example_en = '', example_ja = ''], i) => ({
    id: 'demo-' + (i + 1), type: 'idiom', number: i + 1, unit: 1, english, japanese, example_en, example_ja
  }))
};
