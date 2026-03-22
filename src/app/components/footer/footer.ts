import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { URLS } from '../../config/urls';

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './footer.html',
  styleUrl: './footer.scss'
})
export class FooterComponent {
  openAnalytics(): void {
    window.open(URLS.flagCounter, '_blank', 'noopener,noreferrer');
  }
}
