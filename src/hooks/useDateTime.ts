import { useState, useEffect } from 'react';

export function useDateTime() {
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const hours = now.getHours();
  let greeting = "Chào buổi sáng";
  if (hours >= 12 && hours < 18) {
    greeting = "Chào buổi chiều";
  } else if (hours >= 18) {
    greeting = "Chào buổi tối";
  }

  const formattedDate = `Ngày ${now.getDate().toString().padStart(2, '0')} tháng ${(now.getMonth() + 1).toString().padStart(2, '0')} năm ${now.getFullYear()}`;
  const formattedTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;

  return { greeting, formattedDate, formattedTime, now };
}
