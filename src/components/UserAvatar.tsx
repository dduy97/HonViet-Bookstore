import { useState } from 'react';
import type { User } from '../types';

interface UserAvatarProps {
  user: Pick<User, 'name' | 'avatar'>;
  size?: number;
  className?: string;
}

export default function UserAvatar({ user, size = 44, className = '' }: UserAvatarProps) {
  const [failedSource, setFailedSource] = useState<string>();
  const source = user.avatar;
  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toLocaleUpperCase('vi');

  return (
    <span
      className={`user-avatar ${className}`.trim()}
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.32)) }}
      aria-hidden="true"
    >
      {source && source !== failedSource ? (
        <img src={source} alt="" onError={() => setFailedSource(source)} />
      ) : (
        initials || 'HV'
      )}
    </span>
  );
}
