export default function () {
  console.log('URL type:', typeof URL);

  try {
    const parsed = new URL('http://localhost:8000');
    console.log('Hostname:', parsed.hostname);
    console.log('Protocol:', parsed.protocol);
  } catch (error) {
    console.log('Original error:', String(error));
  }
}