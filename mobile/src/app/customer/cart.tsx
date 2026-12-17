import { useState } from 'react';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { api } from '../../lib/api';
import { useData, useAction, useSession } from '../../lib/queries';
import { Button, Card, ErrorText, Field, Loading, Screen, styles, money } from '../../components/ui';

export default function Cart() {
  const q = useData('/shop/cart');
  const checkout = useAction('/shop/checkout');
  const session = useSession();
  const [notes, setNotes] = useState('');
  const [fulfilment, setFulfilment] = useState<'PICKUP' | 'DELIVERY'>('PICKUP');
  const [address, setAddress] = useState({ fullName: session?.profile.fullName ?? '', mobile: session?.profile.mobile ?? '', line1: '', line2: '', city: '', state: '', pincode: '' });
  const [error, setError] = useState<unknown>();
  const [updating, setUpdating] = useState(false);
  async function changeItem(id: string, quantity?: number) {
    setUpdating(true); setError(undefined);
    try { await api(`/shop/cart/items/${id}`, quantity === undefined ? 'DELETE' : 'PATCH', quantity === undefined ? undefined : { quantity }); await q.refetch(); }
    catch (e) { setError(e); }
    finally { setUpdating(false); }
  }
  const addressValid = address.fullName.trim().length >= 2 && /^[6-9]\d{9}$/.test(address.mobile) && address.line1.trim().length >= 3 && address.city.trim().length >= 2 && address.state.trim().length >= 2 && /^[1-9]\d{5}$/.test(address.pincode);
  return <Screen title="Your cart">
    {q.isPending ? <Loading /> : null}
    <ErrorText error={q.error || checkout.error || error} />
    {q.data?.items.map((i: any) => <Card key={i.id}>
      <Text style={styles.label}>{i.product.name}</Text>
      <Text style={styles.text}>{i.variant?.name} · Quantity {i.quantity} · {money(i.lineTotal)}</Text>
      {i.message && <Text style={styles.text}>{i.message}</Text>}
      <View style={styles.row}>
        <Button title="−" secondary disabled={updating || i.quantity <= 1} onPress={() => void changeItem(i.id, i.quantity - 1)} />
        <Button title="+" secondary disabled={updating || i.quantity >= 20} onPress={() => void changeItem(i.id, i.quantity + 1)} />
        <Button title="Remove" secondary disabled={updating} onPress={() => void changeItem(i.id)} />
      </View>
    </Card>)}
    <Text style={styles.title}>{money(q.data?.total)}</Text>
    <Button title={fulfilment === 'PICKUP' ? '✓ Showroom pickup' : 'Showroom pickup'} secondary onPress={() => setFulfilment('PICKUP')} />
    <Button title={fulfilment === 'DELIVERY' ? '✓ Home delivery' : 'Home delivery'} secondary onPress={() => setFulfilment('DELIVERY')} />
    {fulfilment === 'DELIVERY' && <Card>{(Object.keys(address) as (keyof typeof address)[]).map(key => <Field key={key} label={({ fullName: 'Recipient name', mobile: 'Mobile number', line1: 'Street address', line2: 'Address line 2 (optional)', city: 'City', state: 'State', pincode: 'PIN code' })[key]} value={address[key]} onChangeText={value => setAddress(a => ({ ...a, [key]: value }))} keyboardType={key === 'mobile' || key === 'pincode' ? 'number-pad' : 'default'} maxLength={key === 'mobile' ? 10 : key === 'pincode' ? 6 : 200} />)}</Card>}
    <Text style={styles.subtitle}>You can pay online after placing your order.</Text>
    <Field label="Order notes (optional)" value={notes} onChangeText={setNotes} maxLength={500} />
    <Button title={checkout.isPending ? 'Placing order…' : 'Place order'} disabled={checkout.isPending || updating || !q.data?.items.length || q.data?.items.some((i: any) => !i.available) || (fulfilment === 'DELIVERY' && !addressValid)} onPress={() => checkout.mutate({ fulfilment, notes, ...(fulfilment === 'DELIVERY' && { address }) }, { onSuccess: r => router.replace({ pathname: '/customer/order', params: { id: r.id } }) })} />
  </Screen>;
}
