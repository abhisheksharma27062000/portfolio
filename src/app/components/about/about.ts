import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { URLS } from '../../config/urls';
import { TerminalComponent } from '../terminal/terminal';

@Component({
  selector: 'app-about',
  imports: [CommonModule, TerminalComponent],
  templateUrl: './about.html',
  styleUrl: './about.scss'
})
export class AboutComponent {
  githubUrl = URLS.github;
  linkedinUrl = URLS.linkedin;
}
