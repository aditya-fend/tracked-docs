import type { GetServerSideProps } from "next";
import { getAuthenticatedUser } from "@/lib/auth";

export default function Home() {
  return null;
}

export const getServerSideProps: GetServerSideProps = async ({ req }) => {
  const user = await getAuthenticatedUser(req);
  return {
    redirect: {
      destination: user ? "/dashboard" : "/login",
      permanent: false,
    },
  };
};
