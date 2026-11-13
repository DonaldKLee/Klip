/**
 * Specific, realistic actions for tests: a job application, a meeting message and a cold-outreach
 * list. They exercise sending, recipients, inputs and the send limit. They are not what users start
 * from (those are the generic starters in shared/action-file.ts).
 */

import type { ActionFile } from '../action-file'

export type SampleKind = 'job' | 'meeting' | 'outreach'

/** Placeholder people and example.com addresses only. It parses. */
export function sampleAction(id: string, kind: SampleKind): ActionFile {
  switch (kind) {
    case 'job':
      return {
        id,
        name: 'Apply to this job',
        about: 'Fills in the job application on your screen with your details.',
        desktop: 'act',
        sections: {
          Goal: 'Fill in the application for the job that is open on my screen, using only the facts below.\nDone means every field I have a fact for is filled in, and I have pressed Submit myself or approved it.',
          Inputs: '- notes: Anything about this job I should know? []',
          Sources: '- The job page or application form open on my screen.',
          Context:
            '- Name: Gregory Example\n- Email: gregory@example.com\n- Phone: 555-0100\n- Lives in: Calgary, Canada\n- Résumé: ~/Documents/Resume.pdf\n- LinkedIn: https://www.linkedin.com/in/gregory-example\n- Work authorization:\n  - Job in Canada: Canadian citizen, no sponsorship needed.\n  - Job in the United States: needs TN visa sponsorship.\n  - Anywhere else: say so and stop.',
          Steps:
            '1. Read the job page. Note the job title, the company and the country the job is in.\n2. Open the application form if it isn’t open yet.\n3. Fill in each field from Context. Pick the work authorization answer for the job’s country.\n4. Attach the résumé if the form asks for one.\n5. Leave any field you have no fact for empty, and list it.\n6. Press Submit last. Klip asks me before it is sent.',
          Checks: '- Every answer comes from Context or my notes, not from a guess.\n- The sponsorship answer matches the job’s country.',
          Output: 'The job title and company, what you filled in, and the fields you left empty.',
          'Stop if': '- The site asks me to sign in or to solve a puzzle.\n- A question asks for something not in Context, such as salary or a cover letter.',
          Never: '- Make up an answer.\n- Answer optional questions about race, gender, disability or veteran status.\n- Upload any file except the résumé.',
        },
      }
    case 'meeting':
      return {
        id,
        name: 'Send meeting message',
        about: 'Makes a meeting doc from your template and posts it in Slack.',
        desktop: 'act',
        sections: {
          Goal: 'Make a new meeting doc from the template below and post a short message about it in the #tech Slack channel.',
          Inputs: '- topic: What is the meeting about? [Weekly sync]\n- when: When is it? [today]',
          Context: 'The meeting doc template:\n\n```\nTitle: {topic}, {when}\nAttendees:\nAgenda:\n1.\n2.\n3.\nDecisions:\nAction items (who, what, by when):\n```',
          Steps:
            '1. Open https://docs.new in the browser to make a new Google Doc.\n2. Type the template, with {topic} and {when} filled in.\n3. Copy the doc’s link from the Share button or the address bar.\n4. Open Slack and go to the #tech channel.\n5. Write the message from Messages, with the link, and send it.',
          Checks: '- The doc title has the topic and the date.\n- The message has the link and nothing else from the doc.',
          Output: 'The doc’s link and the message as it was sent.',
          Messages: '- Slack, channel #tech\n  Text: Notes doc for {topic} ({when}): <link>. Add your items before we start.\n  Tone: plain and friendly. No @channel or @here.',
          'Stop if': '- Google or Slack asks me to sign in.\n- There is no #tech channel.',
          Never: '- Post anywhere except #tech.\n- Share the doc outside my company.',
        },
      }
    case 'outreach':
      return {
        id,
        name: 'Cold outreach',
        about: 'Emails each person on a list, one email each.',
        desktop: 'act',
        sections: {
          Goal: 'Send one short, personal email to each person I list, from my own email app.',
          Inputs: '- people: Who to write to? One per line: name, email\n- reason: Why are you writing? [to ask for a 20-minute intro call]',
          Context: '- I am Gregory Example, a product designer in Calgary.\n- I write in a plain, friendly way and keep emails under 120 words.',
          Steps:
            '1. Open my email app (Mail or Gmail in the browser).\n2. For each person, one at a time: start a new email, fill in To, Subject and the body from Messages, then send it.\n3. After each send, tick that person off before starting the next.',
          Checks: '- Each person gets exactly one email.\n- The greeting uses the name that goes with that address.',
          Output: 'A list: each person, and sent or not sent with the reason.',
          Messages:
            '- Email to each person on the list, one at a time\n  Subject: Quick question, {first name}\n  Body: Hi {first name}, I’m Gregory. I’m writing {reason}. One line on why them. Would a short call next week work?\n  Sign-off: Thanks, Gregory',
          'Stop if': '- An address looks wrong or a name is missing.\n- The email app asks me to sign in.',
          Never: '- Put more than one person in To, Cc or Bcc.\n- Attach files.\n- Send to anyone not on the list.',
        },
      }
  }
}
