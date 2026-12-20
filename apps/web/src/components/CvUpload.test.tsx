import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CvUpload, validateCvFile } from './CvUpload';

const file = (name: string, size = 100, type = 'application/pdf') =>
  new File([new Uint8Array(size)], name, { type });

describe('validateCvFile', () => {
  it('accepts PDF and DOCX up to 5 MB', () => {
    expect(validateCvFile(file('cv.pdf'))).toBeNull();
    expect(validateCvFile(file('CV.DOCX'))).toBeNull();
  });
  it('rejects other types, empty and too big files', () => {
    expect(validateCvFile(file('cv.txt'))).toMatch(/PDF sau DOCX/);
    expect(validateCvFile(file('cv.pdf', 0))).toMatch(/gol/);
    expect(validateCvFile(file('cv.pdf', 5 * 1024 * 1024 + 1))).toMatch(/5 MB/);
  });
});

describe('<CvUpload>', () => {
  it('uploads a dropped PDF', async () => {
    const onUpload = vi.fn().mockResolvedValue(undefined);
    render(<CvUpload onUpload={onUpload} />);
    const pdf = file('cv.pdf');
    fireEvent.drop(screen.getByTestId('cv-dropzone'), { dataTransfer: { files: [pdf] } });
    await waitFor(() => expect(onUpload).toHaveBeenCalledWith(pdf));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not upload a wrong file type and shows why', async () => {
    const onUpload = vi.fn();
    render(<CvUpload onUpload={onUpload} />);
    fireEvent.change(screen.getByLabelText('Fișier CV'), { target: { files: [file('poza.png')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('PDF sau DOCX');
    expect(onUpload).not.toHaveBeenCalled();
  });

  it('shows the API error when the upload fails', async () => {
    render(
      <CvUpload onUpload={vi.fn().mockRejectedValue(new Error('Fișierul nu poate fi citit'))} />,
    );
    fireEvent.change(screen.getByLabelText('Fișier CV'), { target: { files: [file('cv.pdf')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Fișierul nu poate fi citit');
  });
});
