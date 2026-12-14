// Third-party notices shown on the Licenses screen. Kept in sync with
// package.json by __tests__/screens.test.tsx. Full transitive list: README.md.
export interface Notice {
  name: string;
  license: string;
  text?: string;
}

const SQLCIPHER_LICENSE = "Copyright (c) 2008-2024, ZETETIC LLC\nAll rights reserved.\n\nRedistribution and use in source and binary forms, with or without\nmodification, are permitted provided that the following conditions are met:\n    * Redistributions of source code must retain the above copyright\n      notice, this list of conditions and the following disclaimer.\n    * Redistributions in binary form must reproduce the above copyright\n      notice, this list of conditions and the following disclaimer in the\n      documentation and/or other materials provided with the distribution.\n    * Neither the name of the ZETETIC LLC nor the\n      names of its contributors may be used to endorse or promote products\n      derived from this software without specific prior written permission.\n\nTHIS SOFTWARE IS PROVIDED BY ZETETIC LLC ''AS IS'' AND ANY\nEXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED\nWARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE\nDISCLAIMED. IN NO EVENT SHALL ZETETIC LLC BE LIABLE FOR ANY\nDIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES\n(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;\nLOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND\nON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT\n(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS\nSOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.";

export const notices: Notice[] = [
  {
    name: 'SQLCipher Community Edition',
    license: 'BSD-style (version 4.17.0, bundled by expo-sqlite)',
    text: SQLCIPHER_LICENSE,
  },
  {
    name: 'SQLite',
    license: 'Public domain (version 3.53.3, via SQLCipher)',
    text: 'The author disclaims copyright to this source code. In place of a legal notice, here is a blessing: May you do good and not evil. May you find forgiveness for yourself and forgive others. May you share freely, never taking more than you give.',
  },
  {
    name: 'OpenSSL',
    license: 'Apache License 2.0 (libcrypto 3.3.2, used by SQLCipher for encryption)',
  },
  { name: 'expo', license: 'MIT' },
  { name: 'expo-constants', license: 'MIT' },
  { name: 'expo-linking', license: 'MIT' },
  { name: 'expo-router', license: 'MIT' },
  { name: 'expo-splash-screen', license: 'MIT' },
  { name: 'expo-sqlite', license: 'MIT' },
  { name: 'expo-status-bar', license: 'MIT' },
  { name: 'expo-system-ui', license: 'MIT' },
  { name: 'react', license: 'MIT' },
  { name: 'react-native', license: 'MIT' },
  { name: 'react-native-safe-area-context', license: 'MIT' },
  { name: 'react-native-screens', license: 'MIT' },
  { name: 'react-native-gesture-handler', license: 'MIT' },
  { name: 'react-native-reanimated', license: 'MIT' },
  { name: 'react-native-worklets', license: 'MIT' },
];
