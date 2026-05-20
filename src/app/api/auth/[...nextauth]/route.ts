/**
 * S P Spices — Next-Auth Credentials Authentication API Handler
 * Handles secure user authentication, role-based JWT sessions,
 * and middleware integration inside Next.js App Router.
 */

import NextAuth, { NextAuthOptions, DefaultSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcrypt";
import { dbQuery } from "@/utils/db";

// Extend NextAuth typings to support custom roles and IDs
declare module "next-auth" {
  interface User {
    id: string;
    role: string;
  }
  interface Session {
    user: {
      id: string;
      role: string;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: string;
  }
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "S P Spices Diary Secure Login",
      credentials: {
        email: { label: "Email", type: "email", placeholder: "admin@spspices.com" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error("Please enter both email and password.");
        }
        
        try {
          // Query user by email from Neon PostgreSQL
          const { rows } = await dbQuery(
            "SELECT id, name, email, password_hash, role FROM users WHERE email = $1",
            [credentials.email.toLowerCase().trim()]
          );
          
          if (rows.length === 0) {
            throw new Error("No user found with this email.");
          }
          
          const user = rows[0];
          
          // Verify secure bcrypt password
          const isValid = await bcrypt.compare(credentials.password, user.password_hash);
          
          if (!isValid) {
            throw new Error("Incorrect password. Please try again.");
          }
          
          // Return Next-Auth compatible user details
          return {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
          };
        } catch (error: any) {
          console.error("[Auth Error]", error);
          throw new Error(error.message || "An error occurred during authentication.");
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id;
        session.user.role = token.role;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 12 * 60 * 60, // 12 hours session validity
  },
  secret: process.env.NEXTAUTH_SECRET,
};

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
