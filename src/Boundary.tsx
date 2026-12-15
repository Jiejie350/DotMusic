import React from 'react';
import { ScrollView, Text } from 'react-native';

export const CrashScreen = ({ title, text }: { title: string; text: string }) => (
  <ScrollView style={{ flex: 1, backgroundColor: '#060505' }} contentContainerStyle={{ padding: 24, paddingTop: 64 }}>
    <Text selectable style={{ color: '#f5f3f3', fontFamily: 'monospace', fontSize: 13, lineHeight: 19 }}>
      {title}{'\n\n'}{text}
    </Text>
  </ScrollView>
);

export class Boundary extends React.Component<{ children: React.ReactNode }, { err: string }> {
  state = { err: '' };
  static getDerivedStateFromError(e: any) { return { err: String(e?.stack || e) }; }
  render() {
    return this.state.err ? <CrashScreen title="dot. crashed while drawing:" text={this.state.err} /> : this.props.children;
  }
}
