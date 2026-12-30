// End-to-end tests of the whole site.
//   cd tools/tests && npm install && npm test          all the tests
//   npm test -- quiz                                   only those whose name contains "quiz"
// They use the installed Google Chrome; set CHROME_PATH to use another executable.
import { runAll } from './harness.mjs';
import './specs/home.mjs';
import './specs/layout.mjs';
import './specs/explore.mjs';
import './specs/quiz.mjs';
import './specs/phone.mjs';

process.exit(await runAll(process.argv[2]) ? 1 : 0);
