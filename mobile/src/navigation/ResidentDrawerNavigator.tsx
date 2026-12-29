import React from 'react';
import { createDrawerNavigator } from '@react-navigation/drawer';
import { ResidentDrawerContent } from '../components/ResidentDrawerContent';
import { ResidentNavigator, ResidentStackParamList } from './ResidentNavigator';
export type ResidentDrawerParamList = {
  ResidentStack: { screen?: keyof ResidentStackParamList } | undefined;
};
const Drawer = createDrawerNavigator<ResidentDrawerParamList>();
export function ResidentDrawerNavigator() {
  return (
    <Drawer.Navigator
      detachInactiveScreens={false}
      screenOptions={{ headerShown: false }}
      drawerContent={(props) => <ResidentDrawerContent {...props} />}
    >
      <Drawer.Screen name="ResidentStack" component={ResidentNavigator} />
    </Drawer.Navigator>
  );
}
export default ResidentDrawerNavigator;
