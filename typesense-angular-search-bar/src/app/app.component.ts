import { Component, ChangeDetectionStrategy } from '@angular/core';
import { HeadingComponent } from './components/heading/heading.component';
import { SearchBarComponent } from './components/search-bar/search-bar.component';
import { BookListComponent } from './components/book-list/book-list.component';

@Component({
  selector: 'app-root',
  imports: [HeadingComponent, SearchBarComponent, BookListComponent],
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './app.component.css',
})
export class AppComponent {}
