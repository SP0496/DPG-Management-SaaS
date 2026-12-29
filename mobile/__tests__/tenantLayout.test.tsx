import React from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { fireEvent, render, renderHook } from '@testing-library/react-native';
import { Badge, Button, colors, t, Choices, HorizontalChoices, InfoBox, Item, Link, Pair, ReceiptHeading, useCompactLayout } from '../src/screens/resident/TenantUI';

describe('Tenant controls', () => {
  afterEach(() => jest.restoreAllMocks());

  it('keeps actions and choices at least 48 dp high and exposes state', () => {
    const press = jest.fn();
    const screen = render(
      <View>
        <Link disabled onPress={press}>Retry</Link>
        <Item onPress={press}>Account Settings</Item>
        <Choices options={['Open', 'Closed']} value="Open" onChange={press} />
      </View>
    );
    for (const control of screen.getAllByRole('button')) {
      expect(StyleSheet.flatten(control.props.style).minHeight).toBeGreaterThanOrEqual(48);
    }
    fireEvent.press(screen.getByRole('button', { name: 'Retry', disabled: true }));
    expect(press).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Open', selected: true })).toBeTruthy();
    fireEvent.press(screen.getByText('Closed'));
    expect(press).toHaveBeenCalledWith('Closed');
  });

  it('allows financial values to move to another line and protects status labels', () => {
    const screen = render(
      <View>
        <Pair label="Monthly Rent">₹12,000.00</Pair>
        <Badge>Open</Badge>
      </View>
    );
    const row = screen.UNSAFE_getByType(Pair).findByType(View);
    expect(StyleSheet.flatten(row.props.style).flexWrap).toBe('wrap');
    expect(StyleSheet.flatten(screen.getByText('Open').props.style).flexShrink).toBe(0);
  });

  it('uses the resident palette, outlined cards and separate primary and secondary actions', () => {
    expect(colors.muted).toBe('#6B7280');
    expect(t.card).toMatchObject({ padding: 16, borderRadius: 16, borderColor: '#E5E7EB' });
    expect(t.mono.fontFamily).toBe('TenantMono');
    const screen = render(
      <View>
        <Button onPress={jest.fn()}>Pay Rent</Button>
        <Button secondary onPress={jest.fn()}>Rent Details</Button>
      </View>
    );
    const [primary, secondary] = screen.getAllByRole('button');
    expect(StyleSheet.flatten(primary.props.style)).toMatchObject({
      minHeight: 48, borderRadius: 12, backgroundColor: '#635BFF',
    });
    expect(StyleSheet.flatten(secondary.props.style)).toMatchObject({
      backgroundColor: '#fff', borderColor: '#E5E7EB',
    });
  });

  it.each([
    [320, 1, true], [360, 1, false], [390, 1, false], [430, 1, false],
    [320, 1.5, true], [360, 1.5, true], [390, 1.5, true], [430, 1.5, true],
  ] as const)('reflows at %i dp and font scale %f', (width, fontScale, compact) => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 720, scale: 3, fontScale });
    expect(renderHook(useCompactLayout).result.current).toBe(compact);
  });

  it('centers pill choices and supports horizontal filter rows', () => {
    const onChange = jest.fn();
    const screen = render(
      <View>
        <Choices options={['All', 'Paid']} value="All" onChange={onChange} />
        <HorizontalChoices options={['All', 'Payments', 'Complaints', 'Move-Out', 'Deposit']} value="All" onChange={onChange} />
        <InfoBox>Mandatory notices cannot be turned off.</InfoBox>
        <ReceiptHeading title="GrihaSutra" />
      </View>
    );
    const allButtons = screen.getAllByRole('button', { name: 'All', selected: true });
    expect(StyleSheet.flatten(allButtons[0].props.style).alignItems).toBe('center');
    expect(StyleSheet.flatten(allButtons[1].props.style).alignItems).toBe('center');
    fireEvent.press(screen.getByText('Deposit'));
    expect(onChange).toHaveBeenCalledWith('Deposit');
    expect(screen.getByText('Mandatory notices cannot be turned off.')).toBeTruthy();
    expect(screen.getByText('Official Payment Receipt')).toBeTruthy();
  });
});
