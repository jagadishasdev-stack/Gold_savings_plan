import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { OTPInput } from '@/components/common/otp-input';

function Harness({ onComplete }: { onComplete: (v: string) => void }) {
  const [v, setV] = useState('');
  return <OTPInput value={v} onChange={setV} onComplete={onComplete} />;
}

describe('OTPInput', () => {
  it('renders six labelled digit boxes', () => {
    render(<Harness onComplete={() => {}} />);
    expect(screen.getAllByRole('textbox')).toHaveLength(6);
    expect(screen.getByLabelText('Digit 1')).toHaveAttribute('autocomplete', 'one-time-code');
  });

  it('accepts a pasted code, strips non-digits and completes', () => {
    const done = vi.fn();
    render(<Harness onComplete={done} />);
    fireEvent.paste(screen.getByLabelText('Digit 1'), { clipboardData: { getData: () => '12-34 56' } });
    expect(done).toHaveBeenCalledWith('123456');
    expect(screen.getByLabelText('Digit 6')).toHaveValue('6');
  });

  it('fills digits one at a time', () => {
    const done = vi.fn();
    render(<Harness onComplete={done} />);
    '987654'.split('').forEach((d, i) => fireEvent.change(screen.getByLabelText(`Digit ${i + 1}`), { target: { value: d } }));
    expect(done).toHaveBeenCalledWith('987654');
  });
});
