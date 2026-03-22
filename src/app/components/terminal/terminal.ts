import { Component, OnInit, OnDestroy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

interface TerminalLine {
  prompt?: string;
  command?: string;
  output?: string;
  isTyping?: boolean;
  class?: string;
}

@Component({
  selector: 'app-terminal',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './terminal.html',
  styleUrl: './terminal.scss'
})
export class TerminalComponent implements OnInit, OnDestroy {
  lines = signal<TerminalLine[]>([]);
  private timeouts: ReturnType<typeof setTimeout>[] = [];
  private currentSequenceIndex = 0;

  private allSequences: { prompt?: string; command?: string; output?: string; delay: number; class?: string }[][] = [
    [
      { prompt: '~/portfolio', command: 'node -v', delay: 600 },
      { output: 'v22.12.0', delay: 350 },
      { prompt: '~/portfolio', command: 'npm install', delay: 800 },
      { output: 'added 1,247 packages in 12s', delay: 600 },
      { output: '✓ 0 vulnerabilities', delay: 300, class: 'success' },
      { prompt: '~/portfolio', command: 'ng serve --open', delay: 900 },
      { output: 'Compiling @angular/core...', delay: 500 },
      { output: '✓ Compiled successfully.', delay: 400, class: 'success' },
      { output: 'listening on localhost:4200', delay: 300, class: 'info' },
      { prompt: '~/portfolio', command: 'npm run build -- --configuration=production', delay: 900 },
      { output: '✓ Browser bundle: 284.12 kB', delay: 450, class: 'success' },
      { output: '✓ Prerendered 1 route.', delay: 300, class: 'success' },
      { prompt: '~/portfolio', command: 'echo "Ship it 🚀"', delay: 700 },
      { output: 'Ship it 🚀', delay: 400, class: 'highlight' },
    ],
    [
      { prompt: '~/portfolio', command: 'git log --oneline -3', delay: 700 },
      { output: 'a1b2c3d feat: add terminal animation component', delay: 350 },
      { output: 'e4f5g6h refactor: centralize all URLs', delay: 300 },
      { output: 'i7j8k9l style: update to dev theme', delay: 300 },
      { prompt: '~/portfolio', command: 'npx lighthouse http://localhost:4200', delay: 1000 },
      { output: 'Performance:  99', delay: 400, class: 'success' },
      { output: 'Accessibility: 100', delay: 300, class: 'success' },
      { output: 'Best Practices: 100', delay: 300, class: 'success' },
      { output: 'SEO:           100', delay: 300, class: 'success' },
      { prompt: '~/portfolio', command: 'git push origin main', delay: 800 },
      { output: 'Enumerating objects: 42, done.', delay: 400 },
      { output: 'To github.com:beingabu/portfolio.git', delay: 350, class: 'info' },
      { output: '   main -> main', delay: 250, class: 'success' },
    ],
    [
      { prompt: '~/portfolio', command: 'ng test --watch=false', delay: 800 },
      { output: 'TOTAL: 24 SUCCESS', delay: 500, class: 'success' },
      { prompt: '~/portfolio', command: 'npx eslint src/ --ext .ts', delay: 700 },
      { output: '✓ No linting errors found', delay: 400, class: 'success' },
      { prompt: '~/portfolio', command: 'du -sh dist/', delay: 600 },
      { output: '1.4M    dist/', delay: 350 },
      { prompt: '~/portfolio', command: 'cat package.json | grep version', delay: 700 },
      { output: '"version": "1.0.0"', delay: 350, class: 'info' },
      { prompt: '~/portfolio', command: 'npm run deploy', delay: 900 },
      { output: 'Deploying to GitHub Pages...', delay: 500 },
      { output: '✓ Published successfully', delay: 400, class: 'success' },
      { output: 'https://beingabu.github.io/portfolio/', delay: 300, class: 'highlight' },
    ],
  ];

  private currentSetIndex = 0;

  private get sequences() {
    return this.allSequences[this.currentSetIndex % this.allSequences.length];
  }

  ngOnInit(): void {
    this.runSequence();
  }

  ngOnDestroy(): void {
    this.timeouts.forEach(t => clearTimeout(t));
  }

  private runSequence(): void {
    if (this.currentSequenceIndex >= this.sequences.length) {
      // Loop: cycle to next set after a pause
      const t = setTimeout(() => {
        this.lines.set([]);
        this.currentSequenceIndex = 0;
        this.currentSetIndex++;
        this.runSequence();
      }, 4000);
      this.timeouts.push(t);
      return;
    }

    const step = this.sequences[this.currentSequenceIndex];
    const t = setTimeout(() => {
      this.lines.update(current => {
        const newLines = [...current];
        // Keep max 12 lines visible
        if (newLines.length > 11) {
          newLines.shift();
        }
        newLines.push({
          prompt: step.prompt,
          command: step.command,
          output: step.output,
          class: step.class
        });
        return newLines;
      });
      this.currentSequenceIndex++;
      this.runSequence();
    }, step.delay);
    this.timeouts.push(t);
  }
}
