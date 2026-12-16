import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';

const source = pathToFileURL(homedir() + '/nightingale/clinical-workspace/src/');
const { parseNewEntry, parseAmendment, ROSTER } = await import(new URL('chart-api.ts', source));
const { VITALS } = await import(new URL('vitals.ts', source));
const { tree } = await import(new URL('tree.ts', source));
const { action, data } = JSON.parse(readFileSync(0, 'utf8'));

function project() {
  switch (action) {
    case 'catalog':
      return { roster: ROSTER, vitals: VITALS };
    case 'write':
      return data.operation === 'amendment' ? parseAmendment(data) : parseNewEntry(data);
    case 'tree': {
      const model = { ...data, run: { patient: data.patient, start: 0 } };
      return Object.fromEntries(tree(model, { projection: 'encounter' }));
    }
    default:
      throw new Error('Unknown chart operation');
  }
}

process.stdout.write(JSON.stringify(project()));
