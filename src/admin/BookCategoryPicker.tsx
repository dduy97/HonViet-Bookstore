import { useState } from 'react';
import type { Category } from '../types';

export default function BookCategoryPicker({
  categories,
  initialCategory = '',
  disabled = false,
}: {
  categories: Pick<Category, 'name' | 'parentName'>[];
  initialCategory?: string;
  disabled?: boolean;
}) {
  const [selection, setSelection] = useState<{ parent: string; child: string } | null>(null);
  const initial = categories.find(({ name }) => name === initialCategory);
  const parent = selection?.parent ?? initial?.parentName ?? initial?.name ?? '';
  const child = selection?.child ?? (initial?.parentName ? initial.name : '');
  const children = categories.filter((item) => item.parentName === parent);
  return (
    <fieldset className="book-category-picker full-width" disabled={disabled}>
      <legend>Danh mục sách</legend>
      <input type="hidden" name="category" value={child || parent} />
      <label>
        Danh mục mẹ
        <select
          required
          size={5}
          value={parent}
          onChange={(event) => setSelection({ parent: event.target.value, child: '' })}
        >
          <option value="" disabled>
            Chọn danh mục mẹ
          </option>
          {categories
            .filter((item) => !item.parentName)
            .map(({ name }) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
        </select>
      </label>
      <label>
        Danh mục con
        <select
          size={5}
          value={child}
          disabled={!parent || !children.length}
          onChange={(event) => setSelection({ parent, child: event.target.value })}
        >
          <option value="">
            {!parent
              ? 'Chọn danh mục mẹ trước'
              : children.length
                ? 'Không chọn danh mục con'
                : 'Chưa có danh mục con'}
          </option>
          {children.map(({ name }) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}
