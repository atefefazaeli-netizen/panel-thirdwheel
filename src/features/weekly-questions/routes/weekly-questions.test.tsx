// Owner, 10 Dec: "make somewhere in the panel to enter those weekly questions". Mock data.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { errorMessage } from '@/lib/api';
import { db } from '@/mocks/db';
import { renderRoute, signInAs } from '@/test/utils';
import type { WeeklyQuestionGroup } from '../api/types';
import { weeklyQuestionsApi } from '../api/weekly-questions-api';
import { groupRules, parsePasted, takenTexts, textProblem } from '../lib/questions';

const PATH = '/content/weekly-questions';
const bank = () => db().weeklyQuestions.questions;
const byText = (text: string) => bank().find((q) => q.text === text);
const OFF_KEY = 'panel_0123456789ab';
const OFF = 'Sample panel question that is off?';
/** The message staff see when the call is refused. */
const refusal = (call: Promise<unknown>) =>
  call.then(
    () => 'not refused',
    (e: unknown) => errorMessage(e),
  );

describe('Weekly questions: rules', () => {
  it('a text is 1 to 140 characters, one line, not already in the list', () => {
    const taken = takenTexts(bank());
    expect(textProblem('What’s new?', taken)).toBeNull();
    expect(textProblem('x'.repeat(140), taken)).toBeNull();
    expect(textProblem('   ', taken)).toBe('Write the question.');
    expect(textProblem('x'.repeat(141), taken)).toBe('At most 140 characters (this has 141).');
    expect(textProblem('One\ntwo', taken)).toBe('Keep it on one line.');
    // Letter case, quotes and spacing make no difference, as on the server.
    expect(textProblem("  what's something from your  day you wish i'd seen?", taken)).toBe(
      'This question is already in the list.',
    );
    expect(textProblem(OFF, takenTexts(bank(), OFF_KEY))).toBeNull();
  });

  it('reads pasted lines: no empty lines, no bullets or numbers, and says which are wrong', () => {
    expect(parsePasted(`1. First?\r\n\r\n- Second?\n• first?\n${OFF}\n3 things you love?`, takenTexts(bank()))).toEqual(
      [
        { text: 'First?', problem: null },
        { text: 'Second?', problem: null },
        { text: 'first?', problem: 'Twice in this list.' },
        { text: OFF, problem: 'This question is already in the list.' },
        { text: '3 things you love?', problem: null },
      ],
    );
  });

  it('says a group’s rules in words', () => {
    const g: WeeklyQuestionGroup = {
      key: 'repair',
      label: 'Repair',
      hint: '',
      depth: 'deep',
      minStage: 'established',
      unlockAfterDays: 7,
    };
    expect(groupRules(g)).toBe('Deep · after 7 days of answering · not for new couples');
    expect(groupRules({ ...g, depth: 'light', minStage: 'new', unlockAfterDays: 0 })).toBe('Light');
  });

  it('explains the server’s refusals', async () => {
    signInAs(['owner']);
    expect(await refusal(weeklyQuestionsApi.remove('repair_1'))).toBe(
      'Built-in questions can only be turned on or off.',
    );
    expect(await refusal(weeklyQuestionsApi.create({ group: 'dreams', text: OFF.toUpperCase(), only: null }))).toBe(
      'This question is already in the list.',
    );
    expect(await refusal(weeklyQuestionsApi.publish('panel_none'))).toBe(
      'This question no longer exists. It may have been deleted.',
    );
    await weeklyQuestionsApi.publish(OFF_KEY);
    expect(await refusal(weeklyQuestionsApi.remove(OFF_KEY))).toBe(
      'This question is on. Turn it off first, then edit or delete it.',
    );
    expect(await refusal(weeklyQuestionsApi.importMany([{ group: 'dreams', text: 'x'.repeat(141), only: null }]))).toBe(
      'This question is not valid. questions[0].text: 1 to 140 characters, one line.',
    );
  });
});

describe('Weekly questions: the screen', () => {
  it('lists every group with its rules, and filters', async () => {
    const user = userEvent.setup();
    renderRoute(PATH);
    expect(await screen.findByRole('table', { name: 'Repair' })).toBeInTheDocument();
    expect(screen.getByText('13 on')).toBeInTheDocument();
    expect(screen.getByText('1 off')).toBeInTheDocument();
    expect(screen.getByText('Deep · after 7 days of answering · not for new couples')).toBeInTheDocument();
    expect(screen.getByText('Long-distance couples')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Show'), 'off');
    await waitFor(() => expect(screen.queryByRole('table', { name: 'Repair' })).not.toBeInTheDocument());
    expect(screen.getByText(OFF)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search'), 'panel question');
    expect(screen.getByLabelText('Search')).toHaveValue('panel question');
    expect(screen.getByText(OFF)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Search'), ' zzz');
    expect(await screen.findByText('No questions match')).toBeInTheDocument();
  });

  it('adds a question (off), edits it, turns it on after asking, off again, and deletes it', async () => {
    const user = userEvent.setup();
    renderRoute(`${PATH}?group=dreams`);
    await user.click(await screen.findByRole('button', { name: 'Add question' }));
    let dialog = await screen.findByRole('dialog');
    // A question that is already there is refused before it is sent.
    await user.type(within(dialog).getByLabelText('Question'), 'sample DREAMS question 1?');
    await user.click(within(dialog).getByRole('button', { name: 'Add question' }));
    expect(await within(dialog).findByText('This question is already in the list.')).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('Question'));
    await user.type(within(dialog).getByLabelText('Question'), 'Where next?');
    await user.click(within(dialog).getByRole('button', { name: 'Add question' }));
    await waitFor(() => expect(byText('Where next?')).toMatchObject({ group: 'dreams', only: null, active: false }));

    await user.click(await screen.findByRole('button', { name: 'Edit: Where next?' }));
    dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Question'), ' And when?');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(byText('Where next? And when?')).toBeTruthy());

    const NAME = 'Where next? And when?';
    await user.click(await screen.findByRole('switch', { name: `In the app: ${NAME}` }));
    let ask = await screen.findByRole('alertdialog');
    expect(byText(NAME)!.active).toBe(false);
    await user.click(within(ask).getByRole('button', { name: 'Turn on' }));
    await waitFor(() => expect(byText(NAME)!.active).toBe(true));
    // On: it can't be edited or deleted.
    await waitFor(() => expect(screen.getByRole('button', { name: `Edit: ${NAME}` })).toBeDisabled());
    expect(screen.getByRole('button', { name: `Delete: ${NAME}` })).toBeDisabled();

    await user.click(screen.getByRole('switch', { name: `In the app: ${NAME}` }));
    await waitFor(() => expect(byText(NAME)!.active).toBe(false));
    await waitFor(() => expect(screen.getByRole('button', { name: `Delete: ${NAME}` })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: `Delete: ${NAME}` }));
    ask = await screen.findByRole('alertdialog');
    await user.click(within(ask).getByRole('button', { name: 'Delete question' }));
    await waitFor(() => expect(byText(NAME)).toBeUndefined());
  });

  it('a new question needs a group', async () => {
    const user = userEvent.setup();
    renderRoute(PATH);
    await user.click(await screen.findByRole('button', { name: 'Add question' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Question'), 'Where next?');
    await user.click(within(dialog).getByRole('button', { name: 'Add question' }));
    expect(await within(dialog).findByText('Choose a group.')).toBeInTheDocument();
    expect(byText('Where next?')).toBeUndefined();
  });

  it('pastes many: nothing goes in while a line is wrong, then all of them, off', async () => {
    const user = userEvent.setup();
    renderRoute(PATH);
    await user.click(await screen.findByRole('button', { name: 'Paste many' }));
    const dialog = await screen.findByRole('dialog');
    const box = within(dialog).getByLabelText('Questions');
    await user.selectOptions(within(dialog).getByLabelText('Group'), 'closeness_fun');
    await user.selectOptions(within(dialog).getByLabelText('Who sees them'), 'kids_home');
    await user.click(box);
    await user.paste(`1. A?\n2. B?\n3. ${OFF}`);
    expect(await within(dialog).findByText('1 of 3 to fix.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Add 3 questions' })).toBeDisabled();
    await user.clear(box);
    await user.paste('1. A?\n2. B?');
    await user.click(await within(dialog).findByRole('button', { name: 'Add 2 questions' }));
    await waitFor(() => expect(byText('B?')).toBeTruthy());
    for (const t of ['A?', 'B?'])
      expect(byText(t)).toMatchObject({ group: 'closeness_fun', only: 'kids_home', active: false });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('a refused paste keeps the text and says why', async () => {
    const user = userEvent.setup();
    renderRoute(PATH);
    await user.click(await screen.findByRole('button', { name: 'Paste many' }));
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Group'), 'know_me');
    await user.click(within(dialog).getByLabelText('Questions'));
    await user.paste('Late one?');
    // Someone else adds the same question first.
    bank().push({ ...bank()[0]!, key: 'panel_ffffffffffff', text: 'Late one?' });
    await user.click(within(dialog).getByRole('button', { name: 'Add questions' }));
    expect(await within(dialog).findByText('Nothing was added')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Questions')).toHaveValue('Late one?');
  });

  it('built-in questions have no edit or delete', async () => {
    renderRoute(`${PATH}?group=repair`);
    const r = await screen.findByTestId('question-repair_1');
    expect(within(r).getByText('Built-in')).toBeInTheDocument();
    expect(within(r).getByRole('switch')).toBeEnabled();
    expect(within(r).queryByRole('button')).not.toBeInTheDocument();
  });

  it('an editor adds but can’t turn on; a reviewer turns on but can’t add', async () => {
    const { unmount } = renderRoute(PATH, { roles: ['content_editor'] });
    expect(await screen.findByRole('switch', { name: `In the app: ${OFF}` })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add question' })).toBeInTheDocument();
    unmount();
    renderRoute(PATH, { roles: ['content_reviewer'] });
    expect(await screen.findByRole('switch', { name: `In the app: ${OFF}` })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Add question' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Edit: ${OFF}` })).not.toBeInTheDocument();
  });

  it('staff without content access can’t open it', async () => {
    renderRoute(PATH, { roles: ['support_agent'] });
    expect(await screen.findByText(/Not available for your role/)).toBeInTheDocument();
  });
});
