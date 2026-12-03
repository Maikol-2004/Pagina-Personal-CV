import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'

await mkdir('artifacts/gallery',{recursive:true})
const browser=await chromium.launch({headless:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
const base='http://127.0.0.1:4173/'
const names=['AshesFire','MatchUp','My Journey','Portfolio narrativo']
const allNames=['El Toro','MatchUp','Fitness App','AshesFire','My Journey','Portfolio narrativo','LINGO','Eurogrip']
const external='https://el-toro-demo.vercel.app/'
const lingoIndex=allNames.indexOf('LINGO')
const chapters=['screens','features','stack','demo']
const sizes=[{width:390,height:844},{width:1440,height:900}]
async function ready(page){
  await page.waitForFunction(()=>document.querySelector('.dlg')?.getAttribute('data-transition')==='ready',null,{timeout:30000})
}
async function close(page){
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({state:'hidden',timeout:30000})
}
async function disableWebGL(context){
  // Isolate DOM animations from the software GPU. WebGL is tested separately below.
  await context.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      if(type==='webgl'||type==='webgl2'||type==='experimental-webgl')return null
      return original.call(this,type,...args)
    }
  })
}
try{
  for(const reducedMotion of ['reduce','no-preference']){
    for(const viewport of sizes){
      const context=await browser.newContext({viewport,reducedMotion})
      await disableWebGL(context)
      const page=await context.newPage(),errors=[]
      page.setDefaultTimeout(30000)
      page.on('pageerror',e=>errors.push(e.message))
      await page.goto(base,{waitUntil:'domcontentloaded'})
      const access=page.locator('.gallery-access')
      await access.waitFor()
      const entries=access.getByRole('button')
      assert.equal(await entries.count(),allNames.length)
      assert.equal(await entries.nth(lingoIndex).getAttribute('aria-disabled'),'true')
      await entries.nth(lingoIndex).evaluate(el=>el.click())
      assert.equal(await page.getByRole('dialog').count(),0)
      const modes=new Set()
      assert.equal(await page.locator('.hero-actions a').count(),2)
      assert.equal(await page.getByRole('button',{name:'Ver como lista',exact:true}).count(),0)
      assert.equal(await page.locator('.exhibition-directory--fallback').count(),1)
      assert.equal(await page.locator('.reception-grid').count(),0)
      await page.getByLabel('Filtrar experiencias').selectOption('project')
      assert.equal(await page.locator('.tree__stage').count(),7)
      await page.getByLabel('Filtrar experiencias').selectOption('all')
      assert.equal(await page.locator('.skill-ledger').count(),4)
      assert.ok(await page.locator('.skill-ledger').evaluateAll(rows=>rows.every(row=>{const icon=row.querySelector('svg').getBoundingClientRect(),heading=row.querySelector('h3').getBoundingClientRect();return icon.bottom<=heading.top+1})))
      assert.ok(await page.locator('.hero-title').evaluate(el=>el.scrollWidth<=el.clientWidth+2),'Hero title should fit its layout')
      assert.equal(await page.locator('.contact-links a[href="https://github.com/Maikol-2004"]').count(),1)
      for(let i=0;i<names.length;i++){
        await entries.nth(allNames.indexOf(names[i])).click()
        const dialog=page.getByRole('dialog')
        await dialog.waitFor();await ready(page)
        modes.add(await dialog.getAttribute('data-motion'))
        const overview=dialog.locator('.px-overview')
        assert.equal(await overview.count(),1)
        assert.equal(await overview.evaluate(el=>getComputedStyle(el).borderTopWidth),'0px')
        assert.equal(await overview.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)')
        assert.ok(await overview.locator('.px-overview-card,.px-preview').evaluateAll(els=>els.every(el=>getComputedStyle(el).borderTopWidth==='0px'&&getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)')),'Overview elements must not have card frames')
        assert.ok(await dialog.locator('.dlg__scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+2),'No horizontal overflow')
        assert.equal(await overview.locator('[data-unfold-source]').count(),4)
        assert.equal(await dialog.locator('[data-unfold-target]').count(),4)
        for(const key of chapters)assert.equal(await dialog.locator('[data-unfold-target="'+key+'"]').count(),1)
        assert.ok((await overview.locator('h2').textContent()).includes(names[i]),'Expected project '+names[i])
        await overview.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())))
        assert.ok(await overview.locator('img').evaluateAll(imgs=>imgs.every(img=>img.naturalWidth>0)))
        assert.ok((await overview.boundingBox()).height<=viewport.height*1.4,'Overview should be compact')
        if(reducedMotion==='no-preference'){
          await page.screenshot({path:'artifacts/gallery/'+viewport.width+'-'+i+'-overview.png'})
          // Native scrolling expands the features card from its overview column.
          const surface=dialog.locator('[data-unfold-target="features"] .px-unfold-surface')
          await dialog.locator('.dlg__scroll').evaluate(sc=>{
            const r=sc.querySelector('[data-unfold-target="features"]').getBoundingClientRect()
            sc.scrollTop+=r.top-sc.getBoundingClientRect().top-sc.clientHeight*.8
          })
          await page.waitForFunction(()=>Number(document.querySelector('[data-unfold-target="features"] .px-unfold-surface').style.getPropertyValue('--unfold-scale'))<.98)
          await dialog.locator('.dlg__scroll').evaluate(sc=>{
            const r=sc.querySelector('[data-unfold-target="features"]').getBoundingClientRect()
            sc.scrollTop+=r.top-sc.getBoundingClientRect().top-80
          })
          await page.waitForFunction(()=>Number(document.querySelector('[data-unfold-target="features"] .px-unfold-surface').style.getPropertyValue('--unfold-scale'))>.98)
          assert.ok(await surface.isVisible())
          await page.screenshot({path:'artifacts/gallery/'+viewport.width+'-'+i+'-expanded.png'})
        }
        await overview.locator('.px-preview-side .px-preview').first().click()
        const selected=dialog.locator('.px-detail img')
        const expected=await overview.locator('.px-preview-side .px-preview img').first().getAttribute('src')
        await page.waitForFunction(src=>document.querySelector('.px-detail img')?.getAttribute('src')===src,expected)
        await selected.evaluate(img=>img.decode())
        await overview.locator('[data-unfold-source="stack"]').click()
        assert.equal(await dialog.locator('.px-stack-expanded span').count()>0,true)
        await overview.locator('[data-unfold-source="demo"]').click()
        if(i===1){
          await dialog.getByRole('button',{name:'Solicitar plaza',exact:true}).click()
          assert.match(await dialog.getByRole('status').innerText(),/Solicitud registrada/)
        }
        if(i===0){
          await dialog.getByRole('button',{name:'Proyecto B',exact:true}).click()
          assert.match(await dialog.locator('.px-demo .px-metrics').innerText(),/Resultado/)
        }
        await close(page)
      }
      for(const i of [2,7]){
        await entries.nth(i).click();await page.getByRole('dialog').waitFor();await ready(page)
        assert.match(await page.locator('.case-study h2').innerText(),new RegExp(allNames[i]))
        assert.equal(await page.locator('.case-evidence img').count(),3)
        await page.locator('.case-evidence img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())))
        await close(page)
      }
      assert.equal(modes.size,names.length)
      await entries.nth(allNames.indexOf('AshesFire')).click()
      await close(page)
      await context.route(external,r=>r.fulfill({status:200,contentType:'text/html',body:'<title>El Toro test destination</title>'}))
      await entries.first().click()
      await page.waitForURL(external)
      assert.equal(await page.getByRole('dialog').count(),0)
      assert.deepEqual(errors,[])
      console.log('PASS four project overviews, preview navigation, chapters and return',viewport,reducedMotion)
      await context.close()
    }
  }
  for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
    const context=await browser.newContext({viewport,reducedMotion:'no-preference'})
    const page=await context.newPage(),errors=[]
    page.setDefaultTimeout(45000)
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(base,{waitUntil:'domcontentloaded'})
    const gallery=page.locator('.gallery-scroll')
    await gallery.waitFor()
    assert.equal(await page.locator('.gallery-access').count(),0,'No duplicate catalogue at the entrance')
    assert.equal(await page.getByRole('button',{name:'Ver como lista',exact:true}).count(),0)
    async function walk(i){
      await gallery.evaluate((el,index)=>{
        const view=el.querySelector('.gallery-viewport')
        window.scrollTo(0,window.scrollY+el.getBoundingClientRect().top+(el.clientHeight-view.clientHeight)*(21+8*index)/(21+8*7+6))
      },i)
    }
    for(const id of ['ashesfire','matchup','my-journey','portfolio-narrativo']){
      const response=await page.request.get(base+'gallery-posters/editorial/'+id+'.svg')
      assert.ok(response.ok(),'Missing poster '+id)
      const poster=await response.text()
      assert.match(poster,/viewBox="0 0 1400 1120"/)
      assert.match(poster,/data:image\/webp;base64,/)
      assert.ok(!poster.includes('images.unsplash.com'))
      assert.match(poster,/data-cover="approved-art"/,'Expected the approved campaign image for '+id)
    }
    for(const id of ['lingo','fitness','eurogrip']){const r=await page.request.get(base+'gallery-posters/editorial/'+id+'.svg');assert.ok(r.ok());assert.match(await r.text(),/data-cover="project-editorial"/)}
    const toroCover=await page.request.get(base+'gallery-posters/editorial/el-toro.svg')
    assert.ok(toroCover.ok());assert.match(await toroCover.text(),/data-cover="original-hero"/)
    await walk(0)
    await page.locator('.gallery-viewport canvas').waitFor()
    assert.equal(await page.getByLabel('Ambiente de la galería').count(),0)
    assert.equal(await page.locator('.gallery-viewport').getAttribute('data-atmosphere'),'architecture')
    const quality=page.getByLabel('Calidad gráfica')
    for(const mode of ['auto','medium']){
      await quality.selectOption(mode)
      await page.waitForTimeout(350)
      const result=await page.evaluate(()=>new Promise(resolve=>{
        const times=[],start=performance.now()
        let previous=start
        function frame(now){
          times.push(now-previous);previous=now
          if(now-start<1300)requestAnimationFrame(frame)
          else{times.sort((a,b)=>a-b);resolve({fps:Math.round(times.length*1000/(now-start)*10)/10,p95ms:Math.round(times[Math.floor((times.length-1)*.95)])})}
        }
        requestAnimationFrame(frame)
      }))
      console.log('Software renderer frame sample',viewport,mode,JSON.stringify(result))
    }
    await quality.selectOption('medium')
    await page.screenshot({path:'artifacts/gallery/'+viewport.width+'-museum.png'})
    for(let i=0;i<allNames.length;i++){
      await walk(i)
      if(i===0){await context.route(external,r=>r.fulfill({status:200,contentType:'text/html',body:'<title>El Toro test destination</title>'}));await page.getByRole('button',{name:'Visitar web de El Toro ↗',exact:true}).click();await page.waitForURL(external);assert.equal(await page.getByRole('dialog').count(),0);await page.goto(base,{waitUntil:'domcontentloaded'});await gallery.waitFor();await page.getByLabel('Calidad gráfica').selectOption('medium');continue}
      const observe=page.getByRole('button',{name:'Observar '+allNames[i]+' ↗',exact:true})
      await observe.waitFor();await observe.click()
      if(i===lingoIndex){await page.locator('.gallery-coming').waitFor();assert.equal(await page.getByRole('button',{name:/Entrar al proyecto/}).count(),0);await page.getByRole('button',{name:/Continuar recorrido/}).click();continue}
      const enter=page.getByRole('button',{name:/Entrar al proyecto/})
      await enter.waitFor()
      assert.equal(await page.getByRole('dialog').count(),0)
      const scrollBefore=await page.evaluate(()=>window.scrollY)
      await enter.click()
      await page.getByRole('dialog').waitFor()
      await ready(page)
      assert.ok((await page.locator([2,7].includes(i)?'.case-study h2':'.px-overview h2').textContent()).includes(allNames[i]))
      await close(page)
      await enter.waitFor()
      assert.ok(Math.abs((await page.evaluate(()=>window.scrollY))-scrollBefore)<65)
      await page.getByRole('button',{name:/Continuar recorrido/}).click()
      assert.equal(await enter.count(),0)
    }
    await gallery.evaluate(el=>{const v=el.querySelector('.gallery-viewport');window.scrollTo(0,window.scrollY+el.getBoundingClientRect().top+(el.clientHeight-v.clientHeight)*.99)})
    const directory=page.locator('.gallery-wall-directory')
    await directory.waitFor()
    const archive=directory.getByRole('button')
    assert.equal(await archive.count(),allNames.length)
    assert.equal(await archive.nth(lingoIndex).getAttribute('aria-disabled'),'true')
    await archive.nth(lingoIndex).evaluate(el=>el.click())
    assert.equal(await page.getByRole('dialog').count(),0)
    await archive.nth(allNames.indexOf('AshesFire')).click()
    await ready(page)
    await close(page)
    await directory.waitFor()
    await page.screenshot({path:'artifacts/gallery/'+viewport.width+'-final-wall.png'})
    assert.deepEqual(errors,[])
    console.log('PASS eight WebGL exhibits, final-wall directory and return',viewport)
    await context.close()
  }
}finally{await browser.close()}
