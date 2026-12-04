import {test,expect} from '@playwright/test';
test('phone: real-dice match, undo, finish, stats, persistence and export',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');await expect(page.getByRole('heading',{name:'How are we playing?'})).toBeVisible();
  await page.getByRole('button',{name:'Set the table'}).click();await page.locator('#player-count').selectOption('1');await page.locator('[name="player-0"]').fill('Matías');await page.getByRole('button',{name:'Start playing',exact:true}).click();
  await page.locator('[data-action="score"][data-key="sixes"]').click();await page.getByRole('button',{name:'3 18 pts'}).click();await expect(page.locator('.score-table .total')).toContainText('18');
  await page.getByRole('button',{name:'Undo score'}).click();await expect(page.locator('.score-table .total')).toContainText('0');
  const categories=['ones','twos','threes','fours','fives','sixes','three','four','full','small','large','yahtzee','chance'];
  for(const [i,key]of categories.entries()){
    await page.locator(`[data-action="score"][data-key="${key}"]`).click();
    if(i<6)await page.getByRole('button',{name:`3 ${3*(i+1)} pts`}).click();
    else if(['three','four','chance'].includes(key)){await page.locator('[name="value"]').fill('20');await page.getByRole('button',{name:'Save score'}).click();}
    else await page.getByRole('button',{name:key==='full'?'+25':key==='small'?'+30':key==='large'?'+40':'+50',exact:true}).click();
  }
  await expect(page.locator('.winner')).toContainText('303 points');
  await page.reload();await expect(page.locator('.winner')).toBeVisible();
  await page.getByRole('button',{name:'History',exact:true}).click();await expect(page.locator('.match')).toHaveCount(1);
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'Export CSV'}).click();expect((await download).suggestedFilename()).toMatch(/\.csv$/);
  await page.getByRole('button',{name:'Your stats',exact:true}).click();await expect(page.locator('.stat').nth(1)).toContainText('303');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
});
test('virtual dice: roll, keep, reroll, score and resume',async({page})=>{
  await page.goto('/');await page.getByRole('button',{name:'Let’s roll',exact:true}).click();await page.locator('#player-count').selectOption('2');await page.getByRole('button',{name:'Start playing',exact:true}).click();
  await page.getByRole('button',{name:'Roll the dice',exact:true}).click();await page.locator('[data-action="hold"]').first().click();await expect(page.locator('[data-action="hold"]').first()).toHaveAttribute('aria-pressed','true');
  const before=await page.locator('[data-action="hold"]').first().getAttribute('aria-label');await page.getByRole('button',{name:'Roll again · 2 left'}).click();expect(await page.locator('[data-action="hold"]').first().getAttribute('aria-label')).toBe(before);
  await page.locator('[data-action="score"][data-key="chance"]').first().click();await expect(page.getByRole('heading',{name:'Player 2’s turn'})).toBeVisible();
  await page.reload();await expect(page.getByRole('heading',{name:'Player 2’s turn'})).toBeVisible();
});
test('two signed-in browsers join a room and see the same game',async({browser})=>{
  const a=await browser.newContext({extraHTTPHeaders:{'x-local-user':'browser-a-'+crypto.randomUUID()}}),b=await browser.newContext({extraHTTPHeaders:{'x-local-user':'browser-b-'+crypto.randomUUID()}});
  try{
    const p=await a.newPage(),q=await b.newPage();
    for(const [page,name]of [[p,'Matías'],[q,'Player 2']]){await page.goto('/');await expect(page.locator('#profile-form')).toBeVisible();await page.locator('[name="name"]').fill(name);await page.getByRole('button',{name:'Save profile',exact:true}).click();}
    await p.getByRole('button',{name:'Create a room',exact:true}).click();await p.getByRole('button',{name:'Create room',exact:true}).click();await expect(p.locator('.lobby-code')).toBeVisible();const code=await p.locator('.lobby-code').innerText();
    await q.locator('#room-code').fill(code);await q.getByRole('button',{name:'Join room',exact:true}).click();await expect(q.locator('.lobby-code')).toHaveText(code);await expect(p.getByRole('button',{name:'Start the game'})).toBeEnabled({timeout:10000});await p.getByRole('button',{name:'Start the game'}).click();
    await expect(q.getByRole('heading',{name:'Matías’s turn'})).toBeVisible({timeout:10000});await expect(q.getByRole('button',{name:'Roll the dice',exact:true})).toBeDisabled();
    await p.getByRole('button',{name:'Roll the dice',exact:true}).click();await p.locator('[data-action="score"][data-key="chance"]').first().click();await expect(q.getByRole('heading',{name:'Player 2’s turn'})).toBeVisible({timeout:10000});await expect(q.getByRole('button',{name:'Roll the dice',exact:true})).toBeEnabled();
    await q.reload();await expect(q.getByRole('heading',{name:'Player 2’s turn'})).toBeVisible();
  }finally{await a.close();await b.close();}
});
test('fixtures stay inside phone width; peak table scrolls within its container',async({page})=>{
  await page.setViewportSize({width:390,height:844});for(const fixture of ['empty','typical','peak','edge-cases'])for(const route of ['home','stats','history','play']){
    await page.goto(`/?fixture=${fixture}#${route}`);await expect(page.locator('.fixture-banner')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${fixture}/${route}`).toBe(true);
  }
});
