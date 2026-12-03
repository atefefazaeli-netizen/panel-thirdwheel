// Cook together fields (owner, 3 Dec): roles for each partner, a together line, a tip for each step, a
// timer with its note and done note, and a separate amount for each ingredient. Existing drafts are
// never rewritten by opening them. Made-up content.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createItem } from '@/mocks/content-domain';
import { db } from '@/mocks/db';
import { renderRoute } from '@/test/utils';

const draftOf = (id: string) => db().content.items.get(id)!.draft!.snapshot;

function seedRecipe(id: string) {
  const t = createItem(
    {
      id,
      pillar: 'do',
      kind: 'do-home',
      snapshot: {
        catalog: {
          title: 'Lentils for two',
          category: 'nights-in',
          sub: 'Cook together',
          screen: 'Do 1',
          where: ['home'],
          minutes: 50,
          duration: '50 min',
          meta: '50 min · At home',
        },
        body: {
          intro: 'Lentils and rice under crispy onions.',
          ingredients: ['Lentils, 100 g', 'Onions, 2 large', 'Salt'],
          steps: [
            { title: 'Simmer', body: 'Simmer the lentils.' },
            { title: 'Crisp', body: 'Fry the onions until crisp.' },
          ],
          mealBank: { cuisine: 'Levantine', from: ['Lebanon'] },
        },
      },
    },
    { id: 'staff:1', email: null, permissions: [] },
    new Date().toISOString(),
  );
  db().content.items.set(t.item.id, t.item);
  return JSON.parse(JSON.stringify(t.item.draft!.snapshot)) as unknown;
}

describe('Cook together fields (owner, 3 Dec)', () => {
  it('an existing draft opens with its ingredients split into name and amount, and stays as it was until saved', async () => {
    const before = seedRecipe('lentils-for-two');
    renderRoute('/content/lentils-for-two?tab=content', { roles: ['content_editor'] });
    expect(await screen.findByDisplayValue('Lentils')).toBeInTheDocument();
    expect(screen.getByDisplayValue('100 g')).toBeInTheDocument();
    expect(screen.getByDisplayValue('2 large')).toBeInTheDocument();
    // No roles yet: optional, no error; the app splits the steps itself until they are added.
    expect(screen.getByRole('button', { name: 'Add role' })).toBeInTheDocument();
    expect(screen.queryByText(/roles, has 0/)).toBeNull();
    expect(draftOf('lentils-for-two')).toEqual(before);
  });

  it('roles, the together line, who does each step, a tip and a timer with its notes save on the draft', async () => {
    seedRecipe('lentils-again');
    const user = userEvent.setup();
    renderRoute('/content/lentils-again?tab=content', { roles: ['content_editor'] });
    await screen.findByDisplayValue('Lentils');
    await user.click(screen.getByRole('button', { name: 'Add role' }));
    await user.click(screen.getByRole('button', { name: 'Add role' }));
    const titles = screen.getAllByLabelText(/^Role name/);
    const tasks = screen.getAllByLabelText(/^Role tasks/);
    await user.type(titles[0]!, 'Lentils & rice');
    await user.type(tasks[0]!, 'Simmer the lentils, stir in the rice');
    await user.type(titles[1]!, 'Onions & salad');
    await user.type(tasks[1]!, 'Crisp the onions, make the salad');
    await user.type(screen.getByLabelText(/^Together line/), 'Cook the rice, plate up');

    const step1 = screen.getByText('Step 1').closest('li')!;
    await user.click(
      within(within(step1).getByRole('radiogroup', { name: 'Who does it' })).getByRole('radio', { name: 'Role 1' }),
    );
    await user.type(within(step1).getByLabelText(/^Timer \(minutes\)/), '15');
    await user.type(within(step1).getByLabelText(/^Timer note/), 'Lentils simmer');
    await user.type(within(step1).getByLabelText(/^Done note/), 'Just tender. Rice next.');
    const step2 = screen.getByText('Step 2').closest('li')!;
    await user.click(
      within(within(step2).getByRole('radiogroup', { name: 'Who does it' })).getByRole('radio', { name: 'Role 2' }),
    );
    await user.type(within(step2).getByLabelText(/^Tip/), 'Thin slices crisp up best.');

    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(draftOf('lentils-again').body.roles).toBeDefined());
    const body = draftOf('lentils-again').body;
    expect(body).toMatchObject({
      ingredients: [{ name: 'Lentils', amount: '100 g' }, { name: 'Onions', amount: '2 large' }, { name: 'Salt' }],
      roles: [
        { title: 'Lentils & rice', tasks: 'Simmer the lentils, stir in the rice' },
        { title: 'Onions & salad', tasks: 'Crisp the onions, make the salad' },
      ],
      together: 'Cook the rice, plate up',
      intro: 'Lentils and rice under crispy onions.',
      mealBank: { cuisine: 'Levantine', from: ['Lebanon'] },
    });
    expect(body.steps).toMatchObject([
      {
        title: 'Simmer',
        body: 'Simmer the lentils.',
        who: 'me',
        minutes: 15,
        timerNote: 'Lentils simmer',
        doneNote: 'Just tender. Rice next.',
      },
      { title: 'Crisp', body: 'Fry the onions until crisp.', who: 'partner', tip: 'Thin slices crisp up best.' },
    ]);
  });
});
