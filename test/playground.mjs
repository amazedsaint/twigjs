// Drive the actual event handlers with a minimal DOM. Layout and rendering
// belong to a browser smoke test, outside this check.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

test('the quote page agrees with a scan at all 1,202 slider and discount settings', async t => {
  const html=readFileSync(new URL('../examples/playground/index.html',import.meta.url),'utf8')
  const nodes={}
  for (const [,id] of html.matchAll(/\bid="([^"]+)"/g)) {
    nodes[id]={
      setAttribute(name, value){this[name]=value},
      addEventListener(event,fn){this[event]=fn}
    }
  }
  nodes.rate.max=html.match(/id="rate"[^>]*max="(\d+)"/)[1]
  const prior=globalThis.document
  t.after(()=>{if(prior)globalThis.document=prior;else delete globalThis.document})
  globalThis.document={getElementById:id=>nodes[id],querySelector:()=>({})}
  await import('../examples/playground/app.js')
  for(const discounted of [false,true]){
    nodes.discount.checked=discounted
    nodes.discount.change()
    const base=discounted?700:1000
    for(let x=0;x<=600;x++){
      nodes.rate.value=String(x)
      nodes.rate.input()
      const left=base+4*x, right=1600+2*x
      assert.equal(nodes.winner.textContent,left<=right?'Box':'Compact')
      assert.equal(nodes.total.textContent,'$'+(Math.min(left,right)/100).toFixed(2))
    }
    nodes.jump.onclick()
    assert.equal(Number(nodes.rate.value),discounted?450:300)
    assert.equal(nodes.winner.textContent,'Box')
    nodes.jump.onclick()
    assert.equal(nodes.winner.textContent,'Compact')
  }
  nodes.reset.click()
  assert.equal(nodes.rate.value,'250')
  assert.equal(nodes.discount.checked,false)
})
