import { useState } from 'react';
import { router } from 'expo-router';
import { Text, Image } from 'react-native';
import { api, imageUrl } from '../../lib/api';
import { useData } from '../../lib/queries';
import { Button, Card, ErrorText, Loading, Screen, styles, money } from '../../components/ui';
export default function Wishlist() {
  const q = useData('/shop/wishlist');
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  async function remove(id: string) {
    setBusy(true);
    try { await api(`/shop/wishlist/${id}`, 'DELETE'); await q.refetch(); }
    catch(e) { setError(e); }
    finally { setBusy(false); }
  }
  return <Screen title="Your wishlist"><ErrorText error={q.error || error} />{q.isPending && <Loading />}{q.data?.length === 0 && <Text>No saved jewellery yet.</Text>}{q.data?.map((r: any) => <Card key={r.id}>{r.product.images?.[0]?.url && <Image source={{uri:imageUrl(r.product.images[0].url)}} style={{width:'100%',height:180}} />}<Text style={styles.label}>{r.product.name}</Text><Text style={styles.text}>{money(r.product.pricing?.finalPrice)}</Text><Button title="View product" onPress={() => router.push({pathname:'/customer/product',params:{id:r.product.id}})} /><Button title="Remove from wishlist" secondary disabled={busy} onPress={() => void remove(r.product.id)} /></Card>)}</Screen>;
}
