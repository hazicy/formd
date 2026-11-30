import { test, expect } from '@playwright/test';
test('edit with live Markdown, collaborate, export and delete a document', async ({
  page,
  context,
  request,
}) => {
  const response = await request.post('http://127.0.0.1:3002/api/documents', {
    data: { title: 'Browser collaboration', content: '# Initial' },
  });
  const doc = await response.json();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/#${doc.id}`);
  const editor = page.getByRole('textbox', { name: 'Markdown 编辑器' });
  await expect(editor).toBeEnabled();
  await editor.fill('# Browser test\n\n**Shared** ideas.');
  await expect(editor.getByRole('heading', { level: 1 })).toHaveText(
    'Browser test',
  );
  const second = await context.newPage();
  await second.goto(`/#${doc.id}`);
  const otherEditor = second.getByRole('textbox', { name: 'Markdown 编辑器' });
  await expect(otherEditor).toBeEnabled();
  await expect(otherEditor.locator('.md-strong')).toHaveText('Shared');
  await otherEditor.fill(
    '# Browser test\n\n**Shared** ideas.\n\nFrom another window.',
  );
  await expect(editor.getByText('From another window.')).toBeVisible();
  await expect(page.getByRole('button', { name: '分屏' })).toHaveCount(0);
  const title = page.getByRole('textbox', { name: '文档标题' });
  await title.fill('Shared browser doc');
  await title.press('Enter');
  await expect(
    page.getByRole('navigation', { name: '最近访问' }).getByRole('button', {
      name: 'Shared browser doc',
      exact: true,
    }),
  ).toBeVisible();
  const documentRow = page.getByRole('treeitem', {
    name: 'Shared browser doc',
    exact: true,
  });
  const documentMenu = page.getByRole('button', {
    name: '「Shared browser doc」的更多操作',
  });
  await documentRow.hover();
  await documentMenu.click();
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: '下载 Markdown' }).click();
  expect((await downloadEvent).suggestedFilename()).toBe(
    'Shared browser doc.md',
  );
  await page.screenshot({
    path: 'test-results/workspace-desktop.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(editor.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('button', { name: '打开侧栏' }).click();
  await expect(page.getByRole('tree', { name: '文档库文件树' })).toBeVisible();
  await page.getByRole('button', { name: '关闭侧栏' }).click();
  await page.screenshot({
    path: 'test-results/workspace-mobile.png',
    fullPage: true,
  });
  await editor.fill('# Browser test\n\n| Name |\n| --- |\n| Shared |\n\nDone');
  const table = editor.getByRole('table');
  await expect(table.getByRole('cell', { name: 'Shared' })).toBeVisible();
  await table.getByRole('cell', { name: 'Shared' }).click();
  await expect(table).toHaveCount(0);
  await expect(editor).toContainText('| Name |');
  await page.getByRole('button', { name: '打开侧栏' }).click();
  await documentRow.hover();
  await documentMenu.click();
  await page.getByRole('menuitem', { name: '删除', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '删除', exact: true })
    .click();
  await expect(second.getByRole('status')).toContainText('文档已被删除');
});

test('online members, names, colored selections and wrapped/scrolled remote cursors', async ({
  page,
  context,
  request,
}) => {
  const content = Array.from(
    { length: 65 },
    (_, i) =>
      `${i + 1}. A long collaborative line with several words and 中文文字, wrapping across the editor at narrow widths. Keep writing together.`,
  ).join('\n');
  const response = await request.post('http://127.0.0.1:3002/api/documents', {
    data: { title: 'Presence and cursors', content },
  });
  const doc = await response.json();
  await page.addInitScript(() =>
    localStorage.setItem(
      'formd.profile',
      JSON.stringify({
        id: 'user-alice',
        name: 'Alice',
        color: '#537fba',
        client: 'web',
      }),
    ),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/#${doc.id}`);
  const first = page.getByRole('textbox', { name: 'Markdown 编辑器' });
  await expect(first).toBeEnabled();
  const second = await context.newPage();
  await second.addInitScript(() =>
    localStorage.setItem(
      'formd.profile',
      JSON.stringify({
        id: 'user-bob',
        name: 'Bob',
        color: '#b45e46',
        client: 'web',
      }),
    ),
  );
  await second.setViewportSize({ width: 1440, height: 900 });
  await second.goto(`/#${doc.id}`);
  const other = second.getByRole('textbox', { name: 'Markdown 编辑器' });
  await expect(other).toBeEnabled();
  await expect(
    page.getByRole('button', { name: '在线成员 2 人' }),
  ).toBeVisible();
  await first.focus();
  await first.press('ControlOrMeta+Home');
  for (let offset = 0; offset < 85; offset++) await first.press('ArrowRight');
  await first.press('Shift+ArrowRight');
  await first.press('Shift+ArrowRight');
  const cursor = second.getByRole('img', { name: /Alice 的光标/ });
  await expect(cursor).toBeVisible();
  await expect(other.locator('[class*="_selection_"]')).toHaveText(
    content.slice(85, 87),
  );
  const inputBounds = await other.boundingBox();
  const labelBounds = await cursor.locator('[class*="_label_"]').boundingBox();
  expect(labelBounds!.x).toBeGreaterThanOrEqual(inputBounds!.x);
  expect(labelBounds!.x).toBeLessThan(inputBounds!.x + inputBounds!.width);
  expect(labelBounds!.y).toBeGreaterThan(inputBounds!.y);
  expect(labelBounds!.y).toBeLessThan(inputBounds!.y + inputBounds!.height);
  await second.getByRole('button', { name: '在线成员 2 人' }).click();
  await expect(
    second
      .getByRole('region', { name: '在线成员列表' })
      .getByText('Alice', { exact: true }),
  ).toBeVisible();
  await second.getByRole('textbox', { name: '我的显示名称' }).fill('Bobby');
  await second.getByRole('textbox', { name: '我的显示名称' }).press('Enter');
  await second.getByRole('button', { name: '关闭在线成员' }).click();
  await other.focus();
  await other.press('ArrowRight');
  await expect(page.getByRole('img', { name: /Bobby 的光标/ })).toBeVisible();
  await page.getByRole('button', { name: '在线成员 2 人' }).click();
  await page.screenshot({
    path: 'test-results/presence-members.png',
    fullPage: true,
  });
  await page.getByRole('button', { name: '关闭在线成员' }).click();
  await first.press('ControlOrMeta+End');
  await other.evaluate((element) => {
    const scroller = element.closest('.cm-scroller')!;
    scroller.scrollTop = scroller.scrollHeight;
  });
  await expect(cursor).toHaveAttribute('aria-label', /第 65 行/);
  await second.screenshot({
    path: 'test-results/presence-scrolled.png',
    fullPage: true,
  });
  await second.close();
  await expect(
    page.getByRole('button', { name: '在线成员 1 人' }),
  ).toBeVisible();
  await request.delete(`http://127.0.0.1:3002/api/documents/${doc.id}`);
});

test('organize a document in nested folders without changing its link', async ({
  page,
  request,
}) => {
  const api = 'http://127.0.0.1:3002/api';
  const parent = await (
    await request.post(`${api}/folders`, { data: { name: 'Projects' } })
  ).json();
  const folder = await (
    await request.post(`${api}/folders`, {
      data: { name: 'Drafts', parentId: parent.id },
    })
  ).json();
  const doc = await (
    await request.post(`${api}/documents`, {
      data: { title: 'Move this document', content: '# Draft' },
    })
  ).json();
  const cycle = await request.patch(`${api}/folders/${parent.id}`, {
    data: { parentId: folder.id },
  });
  expect(cycle.status()).toBe(409);
  const duplicate = await request.post(`${api}/folders`, {
    data: { name: 'Projects' },
  });
  expect(duplicate.status()).toBe(409);

  await page.goto(`/#${doc.id}`);
  const tree = page.getByRole('tree', { name: '文档库文件树' });
  const project = tree.getByRole('treeitem', { name: 'Projects', exact: true });
  await project.focus();
  await project.press('ArrowRight');
  await expect(
    tree.getByRole('treeitem', { name: 'Drafts', exact: true }),
  ).toBeVisible();
  await tree
    .getByRole('treeitem', { name: 'Move this document', exact: true })
    .hover();
  await tree
    .getByRole('button', { name: '「Move this document」的更多操作' })
    .click();
  await page.getByRole('menuitem', { name: '移动到…', exact: true }).click();
  const move = page.getByRole('dialog', { name: '移动文档' });
  await move.getByRole('combobox', { name: '移动文件夹到' }).click();
  await page.getByRole('option', { name: 'Projects / Drafts' }).click();
  await move.getByRole('button', { name: '移动', exact: true }).click();
  const location = page.getByText('Projects / Drafts', { exact: true });
  await expect(location).toBeVisible();
  await project.hover();
  await tree.getByRole('button', { name: '「Projects」的更多操作' }).click();
  await page.getByRole('menuitem', { name: '删除', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '删除「Projects」？' });
  await dialog.getByRole('button', { name: '删除', exact: true }).click();
  await expect(project).toHaveCount(0);
  await expect(
    tree.getByRole('treeitem', { name: 'Drafts', exact: true }),
  ).toBeVisible();
  await expect(location).toHaveCount(0);
  await expect(
    page.getByRole('textbox', { name: 'Markdown 编辑器' }),
  ).toContainText('Draft');
  await expect(page).toHaveURL(new RegExp(`#${doc.id}$`));
  expect(
    (await request.delete(`${api}/folders/${folder.id}`)).ok(),
  ).toBeTruthy();
});

test('browse and search the workspace without opening an editor', async ({
  page,
  request,
}) => {
  const api = 'http://127.0.0.1:3002/api';
  const doc = await (
    await request.post(`${api}/documents`, {
      data: { title: 'Workspace search example', content: '# From the list' },
    })
  ).json();

  try {
    await page.goto('/');
    const table = page.getByRole('table');
    const search = page.getByRole('textbox', { name: '搜索文档' });
    const sidebar = page.getByRole('complementary', { name: '工作空间侧栏' });
    await page.getByRole('button', { name: '关闭侧栏' }).click();
    await expect(sidebar).toBeHidden();
    await expect(page.getByRole('button', { name: '首页' })).toBeHidden();
    await page.getByRole('button', { name: '打开侧栏' }).click();
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByRole('button', { name: '首页' })).toBeVisible();
    await expect(table.getByText(doc.title)).toBeVisible();
    await search.fill('no matching document');
    await expect(table.getByText('没有匹配的文档')).toBeVisible();
    await search.fill('workspace search');
    await table.getByRole('button', { name: doc.title, exact: true }).click();
    await expect(
      page.getByRole('textbox', { name: 'Markdown 编辑器' }),
    ).toContainText('From the list');
    await page.goBack();
    await expect(table.getByText(doc.title)).toBeVisible();
    await search.clear();
    await page.getByRole('button', { name: '最近访问', exact: true }).click();
    await expect(table.getByText(doc.title)).toBeVisible();
    await table.getByRole('button', { name: `收藏 ${doc.title}` }).click();
    await page.reload();
    await page.getByRole('button', { name: '收藏', exact: true }).click();
    await expect(table.getByText(doc.title)).toBeVisible();
    await table.getByRole('button', { name: `取消收藏 ${doc.title}` }).click();
    await expect(table.getByText('暂无收藏文档')).toBeVisible();
  } finally {
    await request.delete(`${api}/documents/${doc.id}`);
  }
});

test('comments follow text edits, reload, and resolve across clients', async ({
  page,
  context,
  request,
}) => {
  const api = 'http://127.0.0.1:3002/api';
  const doc = await (
    await request.post(`${api}/documents`, {
      data: {
        title: 'Comment anchors',
        content: 'Before\nReview this paragraph\nAfter',
      },
    })
  ).json();
  try {
    await page.goto(`/#${doc.id}`);
    const editor = page.getByRole('textbox', { name: 'Markdown 编辑器' });
    await expect(editor.getByText('Review this paragraph')).toBeVisible();
    await editor.getByText('Review this paragraph').click();
    await editor.press('Home');
    await editor.press('Shift+End');
    await page.getByRole('button', { name: '添加评论' }).click();
    const comments = page.getByRole('complementary', { name: '文档评论' });
    await comments
      .getByRole('textbox', { name: '新评论' })
      .fill('Can we expand this?');
    await comments.getByRole('button', { name: '发布评论' }).click();
    const second = await context.newPage();
    await second.goto(`/#${doc.id}`);
    await second.getByRole('button', { name: '评论', exact: true }).click();
    const peerComments = second.getByRole('complementary', {
      name: '文档评论',
    });
    await expect(peerComments.getByText('Can we expand this?')).toBeVisible();
    const peerEditor = second.getByRole('textbox', { name: 'Markdown 编辑器' });
    await peerEditor.press('ControlOrMeta+Home');
    await second.keyboard.insertText('Inserted text\n');
    await expect(
      comments.getByRole('button', { name: 'Review this paragraph' }),
    ).toBeVisible();
    await peerComments.getByRole('textbox', { name: '回复内容' }).fill('Done.');
    await peerComments
      .getByRole('button', { name: '回复', exact: true })
      .click();
    await expect(comments.getByText('Done.', { exact: true })).toBeVisible();
    await comments.getByRole('button', { name: '标记为已解决' }).click();
    await expect(
      peerComments.getByText('已解决', { exact: true }),
    ).toBeVisible();
    await second.reload();
    await second.getByRole('button', { name: '评论', exact: true }).click();
    await expect(
      peerComments.getByText('Done.', { exact: true }),
    ).toBeVisible();
    await peerComments.getByRole('button', { name: '重新打开' }).click();
    await expect(
      comments.getByRole('textbox', { name: '回复内容' }),
    ).toBeVisible();
  } finally {
    await request.delete(`${api}/documents/${doc.id}`);
  }
});
