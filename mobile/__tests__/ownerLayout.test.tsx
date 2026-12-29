import React from 'react';
import { Dimensions, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SplashScreen } from '../src/screens/auth/SplashScreen';
import { PhoneAuthLayout } from '../src/screens/auth/PhoneAuthLayout';
import { StatCard } from '../src/screens/owner/StatCard';
import { AppScreen } from '../src/components/AppScreen';
import { AppCard } from '../src/components/AppCard';

describe('Kendra responsive layout', () => {
  afterEach(() => jest.restoreAllMocks());

  it('keeps the approved splash logo contained and renders the reveal tagline', () => {
    const screen = render(<SplashScreen onFinish={jest.fn()} />);
    const logo = screen.getByTestId('splash-brand-logo');
    expect(logo.props.resizeMode).toBe('contain');
    expect(StyleSheet.flatten(logo.props.style)).toMatchObject({maxWidth: '76%', aspectRatio: 4});
    expect(screen.getByText('A smarter way to manage your PG')).toBeTruthy();
  });

  it.each([440, 844])('keeps form controls reachable at %i dp of available height', height => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({width:390, height, scale:1, fontScale:1});
    const screen = render(
      <SafeAreaProvider initialMetrics={{frame:{x:0,y:0,width:390,height},insets:{top:0,bottom:0,left:0,right:0}}}>
        <AppScreen header={<Text>Form title</Text>} footer={<Text>Save form</Text>}>
          <Text>Form fields</Text>
        </AppScreen>
      </SafeAreaProvider>
    );
    const scroll = screen.UNSAFE_getByType(ScrollView);
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(within(scroll).getByText('Form fields')).toBeTruthy();
    for (const label of ['Form title', 'Save form']) {
      expect(screen.getAllByText(label)).toHaveLength(1);
      expect(Boolean(within(scroll).queryByText(label))).toBe(height === 440);
    }
  });

  it.each([[320, 1], [360, 1], [390, 1], [430, 1], [320, 1.5], [430, 1.5]])(
    'keeps amounts intact and supports back navigation at %i dp and font scale %s', (width, fontScale) => {
    const size = {width, height:844, scale:1, fontScale};
    jest.spyOn(Dimensions, 'get').mockReturnValue(size);
    const back = jest.fn();
    const amount = '₹1,23,45,678.90';
    const screen = render(
      <SafeAreaProvider initialMetrics={{frame:{x:0,y:0,width,height:844},insets:{top:0,bottom:0,left:0,right:0}}}>
        <PhoneAuthLayout title="Welcome Back" subtitle="Sign in" onBack={back}>
          <Text>Mobile Number</Text>
        </PhoneAuthLayout>
        <View>
          <StatCard label="Collected" value={amount} caption="This month" iconName="wallet-outline" />
          <StatCard label="Occupied" value="1/2" caption="Beds" iconName="bed-outline" />
        </View>
      </SafeAreaProvider>
    );
    const cards = screen.UNSAFE_getAllByType(AppCard);
    expect(StyleSheet.flatten(cards[0].props.style).minWidth).toBe('100%');
    expect(StyleSheet.flatten(cards[1].props.style).minWidth).toBe(fontScale > 1 ? '100%' : '46%');
    expect(screen.getByText(amount).props.numberOfLines).toBeUndefined();
    fireEvent.press(screen.getByTestId('auth-back'));
    expect(back).toHaveBeenCalledTimes(1);
  });
});
