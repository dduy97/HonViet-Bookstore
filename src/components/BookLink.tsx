import { Link, useLocation, type LinkProps } from 'react-router-dom';
import type { Book } from '../types';
import { bookNavigation, rememberBookPreview, type BookSource } from '../lib/book-navigation';

export default function BookLink({
  book,
  source = 'list',
  ...props
}: Omit<LinkProps, 'to' | 'state' | 'onClick'> & {
  book: Book;
  source?: Exclude<BookSource, 'shelf'>;
}) {
  const location = useLocation();
  const to = `/sach/${encodeURIComponent(book.id)}`;
  const state = bookNavigation(location, source);
  return (
    <Link
      {...props}
      to={to}
      state={state}
      onClick={(event) => {
        rememberBookPreview(book);
        if (
          to === state.from &&
          event.button === 0 &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey &&
          !props.reloadDocument &&
          (!props.target || props.target === '_self')
        )
          event.preventDefault();
      }}
    />
  );
}
