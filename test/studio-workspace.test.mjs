import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source = ['locale.js', 'studio-ui.js'].map(file =>
  readFileSync(new URL('../' + file, import.meta.url), 'utf8')).join('\n');
function workspace(elements = {}) {
  const document = {getElementById: id => elements[id]};
  return vm.runInNewContext(source + '\n;({WorkUI,ReportUI})', {
    location:{search:'?lang=en&cur=USD'}, URLSearchParams, document
  });
}

for (const name of ['people', 'stock']) {
  test(name + ' search combines scope with punctuation-insensitive matching and resets', () => {
    const input = {value:''};
    const scope = {dataset:{[name]:'filtered'}, click() { this.dataset[name]='all'; apply(); }};
    const empty = {};
    const {WorkUI} = workspace({
      [name+'-query']: input, [name+'-scope']: {querySelector:()=>scope}, [name+'-empty']:empty
    });
    const data = name === 'people' ? ['Alice +1 (202) 555-0101', 'Alicia 2025550101'] : ['Sun-Tek 12', 'SunTek 120'];
    const children = data.map((text,i) => ({dataset:{match:String(!i),query:WorkUI.key([text])}}));
    function apply() { WorkUI.filter(name, {children}); }
    input.value = name === 'people' ? '202-555 01 01' : 'SUN TEK 12';
    apply();
    assert.deepEqual(children.map(c=>c.hidden),[false,true]);
    assert.equal(empty.hidden,true);
    input.value='missing';
    apply();
    assert.equal(empty.hidden,false);
    WorkUI.reset(name);
    assert.deepEqual(children.map(c=>c.hidden),[false,false]);
    assert.equal(input.value,'');
    assert.equal(empty.hidden,true);
  });
}

test('Finance shortcuts lead to the corresponding breakdowns in English', () => {
  const {ReportUI} = workspace();
  const stat={sales:80,profit:24,cash:60,masters:9,film:12,meters:2.5,count:1,tax:0};
  const html=ReportUI.finance({stat,win:{cashLabel:'Cash',dateBadge:'Today'},deltaCash:null,
    monthStat:stat,planTarget:600,planPct:10,due:20,taxPct:0,marginPct:30,count:1});
  assert.deepEqual([...html.matchAll(/<button type="button" data-detail="([^"]+)"/g)].map(m=>m[1]),
    ['profit','all-due','fin-masters','film']);
  assert.doesNotMatch(html,/[а-яёА-ЯЁ]|NaN|undefined/);
});
